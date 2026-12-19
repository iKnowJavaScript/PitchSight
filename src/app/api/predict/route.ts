import { NextRequest, NextResponse } from "next/server";
import { predictFixtureWithDecisionModel } from "@/lib/gemini-decision";
import { ALL_LEAGUE_CODES, TOP_LEAGUE_CODES } from "@/lib/leagues";
import { buildPitchStatsIndex, projectPitchStats } from "@/lib/pitch-stats";
import {
  fetchEspnHistoryLookback,
  fetchEspnMultiLeagueScoreboard,
} from "@/lib/providers/espn";
import { fetchFootballDataFixtures } from "@/lib/providers/football-data";
import {
  loadHistoryCache,
  loadPredictionRun,
  loadTrainingState,
  mergeHistoricalMatches,
  saveHistoryCache,
  savePredictionRun,
  saveTrainingState,
} from "@/lib/storage";
import { buildTrainingState } from "@/lib/training";
import type {
  LeagueCode,
  MatchFixture,
  MatchPrediction,
  PredictResponse,
  RankedPickRow,
} from "@/lib/types";

export const maxDuration = 60;

// Returns the last saved run for a date + league from .data/predictions, or 404.
export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date") ?? "";
  const league = req.nextUrl.searchParams.get("league") ?? "all-top";
  const saved = loadPredictionRun(date, league);
  if (!saved) {
    return NextResponse.json({ error: "No saved run for this date and league." }, { status: 404 });
  }
  return NextResponse.json(saved);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      date?: string;
      league?: string;
      model?: "gemini-decision-2" | "gemini-decision-1";
      blendWeight?: number;
      lookbackDays?: number;
      autoTrain?: boolean;
    };

    const date = body.date;
    const leagueParam = body.league ?? "all-top";
    const model = body.model === "gemini-decision-1" ? "gemini-decision-1" : "gemini-decision-2";
    const blendWeight =
      typeof body.blendWeight === "number"
        ? Math.max(0, Math.min(1, body.blendWeight))
        : 0.65;
    const lookbackDays = Math.max(14, Math.min(120, Number(body.lookbackDays) || 45));

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { error: "Please select a valid date (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    const geminiKey =
      req.headers.get("x-gemini-api-key")?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      "";
    const fdKey =
      req.headers.get("x-football-data-key")?.trim() ||
      process.env.FOOTBALL_DATA_API_KEY?.trim() ||
      "";

    const targetLeagues: LeagueCode[] =
      leagueParam === "all-top"
        ? TOP_LEAGUE_CODES
        : leagueParam === "all"
        ? ALL_LEAGUE_CODES
        : [leagueParam as LeagueCode];

    // 1. Query fixtures for the chosen date & league(s)
    const { fixtures: espnFixtures, errors: fixtureErrors } =
      await fetchEspnMultiLeagueScoreboard(targetLeagues, date);

    let fixtures: MatchFixture[] = espnFixtures;
    let providerUsed: PredictResponse["providerUsed"] = "espn";

    if (fixtures.length === 0 && fdKey) {
      const fdSettled = await Promise.allSettled(
        targetLeagues.map((l) => fetchFootballDataFixtures(l, date, fdKey))
      );
      const fdList: MatchFixture[] = [];
      for (const r of fdSettled) {
        if (r.status === "fulfilled") fdList.push(...r.value);
      }
      if (fdList.length > 0) {
        fixtures = fdList;
        providerUsed = "football-data";
      }
    }

    if (fixtures.length === 0) {
      return NextResponse.json({
        date,
        league: leagueParam,
        providerUsed,
        engine: geminiKey ? model : "poisson-fallback",
        geminiConfigured: Boolean(geminiKey),
        blendWeight,
        totalMatches: 0,
        totalPicks: 0,
        trainingMeta: (() => {
          const st = loadTrainingState();
          return {
            totalHistoricalMatches: st?.totalMatches ?? 0,
            trainedAt: st?.trainedAt ?? null,
            lookbackDays: st?.lookbackDays ?? lookbackDays,
            brierScore1X2: st?.calibration.brierScore1X2 ?? null,
            accuracy1X2: st?.calibration.accuracy1X2 ?? null,
          };
        })(),
        matches: [],
        rankedPicks: [],
        notice:
          fixtureErrors.length > 0
            ? `Fixture fetch error: ${fixtureErrors[0]}`
            : `No scheduled matches found on ${date} for the selected league filter. Try another date or switch to "All Top Leagues".`,
      } satisfies PredictResponse);
    }

    // 2. Load (or auto-query) historical training data so predictions are grounded in past results
    let cache = loadHistoryCache();
    let trainingState = loadTrainingState();
    const activeLeagues = Array.from(new Set(fixtures.map((f) => f.league)));

    const cachedForActive = cache.matches.filter((m) => activeLeagues.includes(m.league));
    if ((cachedForActive.length < 10 || !trainingState) && body.autoTrain !== false) {
      try {
        const hist = await fetchEspnHistoryLookback(activeLeagues, Math.min(lookbackDays, 45));
        if (hist.matches.length > 0) {
          cache.matches = mergeHistoricalMatches(cache.matches, hist.matches);
          saveHistoryCache(cache);
          const allTracked = Array.from(
            new Set([...(trainingState?.leagues ?? []), ...activeLeagues])
          );
          const relevant = cache.matches.filter((m) => allTracked.includes(m.league));
          trainingState = buildTrainingState(relevant, allTracked, lookbackDays, "espn");
          saveTrainingState(trainingState);
        }
      } catch {
        // Proceed with whatever history is available or league defaults
      }
    }

    // Cap matches processed in one run to avoid timeout on massive days (25 max sorted chronologically)
    const fixturesToRun = fixtures.slice(0, 25);

    // 3. Evaluate matches through Gemini Decision 2 (batches of 4 concurrent calls)
    const predictions: MatchPrediction[] = [];
    for (let i = 0; i < fixturesToRun.length; i += 4) {
      const batch = fixturesToRun.slice(i, i + 4);
      const settled = await Promise.all(
        batch.map((fx) =>
          predictFixtureWithDecisionModel(fx, trainingState, cache.matches, {
            apiKey: geminiKey,
            model,
            blendWeight,
          })
        )
      );
      predictions.push(...settled);
    }

    // 3b. Project team pitch stats (possession, shots, corners, fouls) from cached history.
    // Only matches before the slate date are used, so past slates aren't fitted on their own results.
    const slateStart = Date.parse(`${date}T00:00:00Z`);
    const statsIndex = buildPitchStatsIndex(
      cache.matches.filter((m) => Date.parse(m.date) < slateStart)
    );
    for (const pred of predictions) {
      pred.pitchStats = projectPitchStats(statsIndex, pred.fixture);
    }

    // 4. Sort matches by HIGHEST probability top pick -> LOWEST
    predictions.sort((a, b) => b.topPick.probability - a.topPick.probability);

    // 5. Flatten ALL picks across ALL matches and sort HIGHEST -> LOWEST
    const rankedPicks: RankedPickRow[] = [];
    for (const pred of predictions) {
      for (const pick of pred.picks) {
        rankedPicks.push({
          rank: 0,
          fixtureId: pred.fixture.id,
          league: pred.fixture.league,
          leagueName: pred.fixture.leagueName,
          kickoffLabel: pred.fixture.kickoffLabel,
          matchDate: pred.fixture.date,
          status: pred.fixture.status,
          statusDetail: pred.fixture.statusDetail,
          homeName: pred.fixture.home.name,
          homeLogo: pred.fixture.home.logo,
          awayName: pred.fixture.away.name,
          awayLogo: pred.fixture.away.logo,
          expectedHomeGoals: pred.expectedHomeGoals,
          expectedAwayGoals: pred.expectedAwayGoals,
          modelEngine: pred.modelEngine,
          pick,
        });
      }
    }

    rankedPicks.sort((a, b) => b.pick.probability - a.pick.probability);
    rankedPicks.forEach((row, idx) => {
      row.rank = idx + 1;
    });

    const anyGemini = predictions.some((p) => p.modelEngine !== "poisson-fallback");
    const effectiveEngine = anyGemini
      ? predictions.find((p) => p.modelEngine !== "poisson-fallback")!.modelEngine
      : "poisson-fallback";

    const firstWarning = predictions.find((p) => p.modelWarning)?.modelWarning;

    const response: PredictResponse = {
      date,
      league: leagueParam,
      providerUsed,
      engine: effectiveEngine,
      geminiConfigured: Boolean(geminiKey),
      blendWeight,
      totalMatches: predictions.length,
      totalPicks: rankedPicks.length,
      trainingMeta: {
        totalHistoricalMatches: trainingState?.totalMatches ?? cache.matches.length,
        trainedAt: trainingState?.trainedAt ?? null,
        lookbackDays: trainingState?.lookbackDays ?? lookbackDays,
        brierScore1X2: trainingState?.calibration.brierScore1X2 ?? null,
        accuracy1X2: trainingState?.calibration.accuracy1X2 ?? null,
      },
      matches: predictions,
      rankedPicks,
      notice:
        fixtures.length > 25
          ? `Showing top 25 of ${fixtures.length} fixtures for performance.`
          : firstWarning,
    };

    let persisted: PredictResponse = response;
    try {
      persisted = savePredictionRun(response);
    } catch {
      // Saving is best-effort; still return the fresh run
    }

    return NextResponse.json(persisted);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Prediction run failed." },
      { status: 500 }
    );
  }
}
