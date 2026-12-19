import { NextRequest, NextResponse } from "next/server";
import { ALL_LEAGUE_CODES, TOP_LEAGUE_CODES } from "@/lib/leagues";
import { fetchEspnHistoryLookback, formatDateISO } from "@/lib/providers/espn";
import { fetchFootballDataHistory } from "@/lib/providers/football-data";
import {
  loadHistoryCache,
  loadTrainingState,
  mergeHistoricalMatches,
  saveHistoryCache,
  saveTrainingState,
} from "@/lib/storage";
import { buildTrainingState } from "@/lib/training";
import type { HistoricalMatch, LeagueCode } from "@/lib/types";

export async function GET() {
  const state = loadTrainingState();
  const cache = loadHistoryCache();
  return NextResponse.json({
    training: state,
    cachedMatchesCount: cache.matches.length,
    cacheUpdatedAt: cache.updatedAt || null,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      league?: string;
      lookbackDays?: number;
      useFootballData?: boolean;
    };

    const leagueParam = body.league ?? "all-top";
    const lookbackDays = Math.max(14, Math.min(180, Number(body.lookbackDays) || 45));
    const fdKey =
      req.headers.get("x-football-data-key")?.trim() ||
      process.env.FOOTBALL_DATA_API_KEY?.trim() ||
      "";

    const leagues: LeagueCode[] =
      leagueParam === "all-top"
        ? TOP_LEAGUE_CODES
        : leagueParam === "all"
        ? ALL_LEAGUE_CODES
        : [leagueParam as LeagueCode];

    const espnRes = await fetchEspnHistoryLookback(leagues, lookbackDays);
    let incoming: HistoricalMatch[] = [...espnRes.matches];
    let provider: "espn" | "football-data" | "mixed" = "espn";

    // Optional enrichment from Football-Data.org if key provided
    if (body.useFootballData && fdKey) {
      const end = new Date(Date.now() - 86400_000);
      const start = new Date(end.getTime() - lookbackDays * 86400_000);
      const fdSettled = await Promise.allSettled(
        leagues.map((l) =>
          fetchFootballDataHistory(l, formatDateISO(start), formatDateISO(end), fdKey)
        )
      );
      let fdCount = 0;
      for (const r of fdSettled) {
        if (r.status === "fulfilled" && r.value.length > 0) {
          incoming = incoming.concat(r.value);
          fdCount += r.value.length;
        }
      }
      if (fdCount > 0) {
        provider = espnRes.matches.length > 0 ? "mixed" : "football-data";
      }
    }

    const cache = loadHistoryCache();
    const mergedMatches = mergeHistoricalMatches(cache.matches, incoming);
    cache.matches = mergedMatches;
    saveHistoryCache(cache);

    const cutoffMs = Date.now() - lookbackDays * 86400_000;
    const activeWindowMatches = mergedMatches.filter(
      (m) =>
        leagues.includes(m.league) &&
        new Date(m.date).getTime() >= cutoffMs
    );

    const trainingMatches =
      activeWindowMatches.length > 0
        ? activeWindowMatches
        : mergedMatches.filter((m) => leagues.includes(m.league));

    if (trainingMatches.length === 0) {
      return NextResponse.json(
        {
          error:
            espnRes.errors.length > 0
              ? `Could not fetch historical matches: ${espnRes.errors[0]}`
              : "No completed historical matches found in the selected lookback window.",
          errors: espnRes.errors,
        },
        { status: 502 }
      );
    }

    const state = buildTrainingState(trainingMatches, leagues, lookbackDays, provider);
    saveTrainingState(state);

    return NextResponse.json({
      success: true,
      newlyFetched: incoming.length,
      totalCached: mergedMatches.length,
      training: state,
      warnings: espnRes.errors.length > 0 ? espnRes.errors : undefined,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Training pipeline failed.",
      },
      { status: 500 }
    );
  }
}
