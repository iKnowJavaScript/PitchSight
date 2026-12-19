import { GoogleGenAI } from "@google/genai";
import { BETTING_OPTIONS, DECISION_QUESTIONS } from "./betting-options";
import {
  applyTemperatureScale,
  computeBaselineProbabilities,
  computeConfidenceFromOption,
  estimateExpectedGoals,
  riskTierForProb,
} from "./poisson";
import {
  buildH2HSummary,
  defaultLeaguePriors,
  findTeamProfile,
  selectFewShotExemplars,
} from "./training";
import type {
  HistoricalMatch,
  LeaguePriors,
  MatchFixture,
  MatchPrediction,
  PickPrediction,
  TeamProfile,
  TrainingState,
} from "./types";

export interface DecisionPredictOptions {
  apiKey?: string;
  model?: "gemini-decision-2" | "gemini-decision-1";
  blendWeight?: number; // 0 = pure Poisson baseline, 1 = pure Gemini Decision API
  temperatureScale?: number;
}

function formatTeamBlock(label: string, name: string, p: TeamProfile | null): string {
  if (!p) {
    return `${label}: ${name} (limited historical data in cache; use league priors)`;
  }
  return [
    `${label}: ${name}`,
    `  Record: ${p.played} GP | ${p.wins}W-${p.draws}D-${p.losses}L | GF ${p.goalsFor} / GA ${p.goalsAgainst} (${(p.goalsFor / Math.max(1, p.played)).toFixed(2)} scored, ${(p.goalsAgainst / Math.max(1, p.played)).toFixed(2)} conceded per match)`,
    `  Home Split: ${p.homePlayed} GP (${p.homeWins}W-${p.homeDraws}D-${p.homeLosses}L, GF ${p.homeGF}/GA ${p.homeGA}) | Away Split: ${p.awayPlayed} GP (${p.awayWins}W-${p.awayDraws}D-${p.awayLosses}L, GF ${p.awayGF}/GA ${p.awayGA})`,
    `  Relative Strength: Attack=${p.attackStrength}x, Defense=${p.defenseStrength}x (HomeAtk=${p.homeAttackStrength}x, AwayAtk=${p.awayAttackStrength}x)`,
    `  Rates: BTTS ${(p.bttsRate * 100).toFixed(0)}% | Over 2.5 ${(p.over25Rate * 100).toFixed(0)}% | Clean Sheet ${(p.cleanSheetRate * 100).toFixed(0)}%`,
    `  Last 5 Form: ${p.recentForm.slice(-5).join("-") || "N/A"} (${p.last5Points} pts, ${p.last5GF} GF / ${p.last5GA} GA)`,
  ].join("\n");
}

function formatExemplarLine(m: HistoricalMatch): string {
  const tot = m.homeGoals + m.awayGoals;
  const btts = m.homeGoals > 0 && m.awayGoals > 0 ? "Y" : "N";
  const o25 = tot >= 3 ? "Y" : "N";
  return `  - ${m.date.slice(0, 10)} [${m.league}] ${m.homeName} ${m.homeGoals}-${m.awayGoals} ${m.awayName} | Res=${m.result} | BTTS=${btts} | O2.5=${o25} | Goals=${tot}`;
}

function buildDecisionInput(
  fixture: MatchFixture,
  priors: LeaguePriors,
  homeProfile: TeamProfile | null,
  awayProfile: TeamProfile | null,
  lambdaHome: number,
  lambdaAway: number,
  h2h: ReturnType<typeof buildH2HSummary>,
  exemplars: HistoricalMatch[],
  trainingMeta: TrainingState | null
): string {
  const sections: string[] = [
    `FOOTBALL MATCH PREDICTION BRIEF (CALIBRATED HISTORICAL CONDITIONING)`,
    `League: ${fixture.leagueName} (${fixture.league})`,
    `Kickoff: ${fixture.date}`,
    `Fixture: ${fixture.home.name} (HOME) vs ${fixture.away.name} (AWAY)`,
    fixture.venue ? `Venue: ${fixture.venue}` : "",
    ``,
    `LEAGUE BASE RATES (${priors.matchesCount} cached historical matches):`,
    `  Home Win: ${(priors.homeWinRate * 100).toFixed(1)}% | Draw: ${(priors.drawRate * 100).toFixed(1)}% | Away Win: ${(priors.awayWinRate * 100).toFixed(1)}%`,
    `  Avg Goals: Home ${priors.avgHomeGoals.toFixed(2)} | Away ${priors.avgAwayGoals.toFixed(2)} | Total ${priors.avgTotalGoals.toFixed(2)}`,
    `  BTTS: ${(priors.bttsRate * 100).toFixed(1)}% | O1.5: ${(priors.over15Rate * 100).toFixed(1)}% | O2.5: ${(priors.over25Rate * 100).toFixed(1)}% | O3.5: ${(priors.over35Rate * 100).toFixed(1)}%`,
    `  Avg Corners: ${priors.avgCorners.toFixed(1)} | Avg Cards: ${priors.avgCards.toFixed(1)}`,
    ``,
    formatTeamBlock("HOME TEAM", fixture.home.name, homeProfile),
    formatTeamBlock("AWAY TEAM", fixture.away.name, awayProfile),
    ``,
    `STATISTICAL DIXON-COLES POISSON MODEL PRIORS:`,
    `  Expected Goals (xG): ${fixture.home.name} ${lambdaHome.toFixed(2)} - ${lambdaAway.toFixed(2)} ${fixture.away.name} (Total xG: ${(lambdaHome + lambdaAway).toFixed(2)})`,
    trainingMeta
      ? `  Backtest Holdout Calibration: ${trainingMeta.calibration.sampleSize} matches | 1X2 Acc ${(trainingMeta.calibration.accuracy1X2 * 100).toFixed(1)}% | Brier ${trainingMeta.calibration.brierScore1X2}`
      : "",
    ``,
    `HEAD-TO-HEAD HISTORY (${h2h.played} meetings in cache):`,
    h2h.played > 0
      ? `  ${fixture.home.name} Wins: ${h2h.homeWins} | Draws: ${h2h.draws} | ${fixture.away.name} Wins: ${h2h.awayWins} | Avg Goals: ${h2h.avgGoals}`
      : `  No direct H2H meetings found in recent lookback window.`,
    ...h2h.recentMatches.map(
      (r) => `  - ${r.date}: ${r.homeName} ${r.homeGoals}-${r.awayGoals} ${r.awayName}`
    ),
    ``,
    `FEW-SHOT LABELED HISTORICAL TRAINING EXEMPLARS (${exemplars.length} real past results):`,
    ...(exemplars.length > 0
      ? exemplars.map(formatExemplarLine)
      : ["  (No cached exemplars loaded yet — rely on league priors and xG.)"]),
    ``,
    `TASK: Evaluate every betting market question independently and return well-calibrated probabilities consistent with football score distributions, home advantage, recent form, H2H, and league base rates.`,
  ];

  return sections.filter((line) => line !== "").join("\n");
}

type DecisionAnswerShape = {
  type?: string;
  noul?: number;
  choice?: string;
  score?: number;
  confidence?: number;
  probabilities?: Record<string, number>;
};

export async function predictFixtureWithDecisionModel(
  fixture: MatchFixture,
  trainingState: TrainingState | null,
  allHistoricalMatches: HistoricalMatch[],
  options: DecisionPredictOptions
): Promise<MatchPrediction> {
  const priors =
    trainingState?.leaguePriors[fixture.league] ?? defaultLeaguePriors(fixture.league);
  const homeProfile = findTeamProfile(
    trainingState,
    fixture.league,
    fixture.home.id,
    fixture.home.name
  );
  const awayProfile = findTeamProfile(
    trainingState,
    fixture.league,
    fixture.away.id,
    fixture.away.name
  );

  const { lambdaHome, lambdaAway } = estimateExpectedGoals(
    homeProfile,
    awayProfile,
    priors
  );
  const baselineMap = computeBaselineProbabilities(lambdaHome, lambdaAway, priors);
  const h2h = buildH2HSummary(allHistoricalMatches, fixture.home.name, fixture.away.name);
  const exemplars = selectFewShotExemplars(
    allHistoricalMatches,
    fixture.league,
    fixture.home.name,
    fixture.away.name,
    16
  );

  const modelName = options.model ?? "gemini-decision-2";
  const blendWeight = Math.max(0, Math.min(1, options.blendWeight ?? 0.65));
  const tempScale =
    options.temperatureScale ?? trainingState?.calibration.temperatureScale ?? 1.0;

  let answers: Record<string, DecisionAnswerShape> | null = null;
  let engineUsed: MatchPrediction["modelEngine"] = "poisson-fallback";
  let modelWarning: string | undefined;
  let tokensInput = 0;
  let latencyMs = 0;

  const apiKey = options.apiKey?.trim();
  if (apiKey) {
    const start = Date.now();
    try {
      const ai = new GoogleGenAI({ apiVersion: "v1beta", apiKey });
      const inputText = buildDecisionInput(
        fixture,
        priors,
        homeProfile,
        awayProfile,
        lambdaHome,
        lambdaAway,
        h2h,
        exemplars,
        trainingState
      );

      // Single forward pass over ALL hardcoded betting market questions (0 output tokens!)
      const result = await ai.decisions.create({
        model: modelName,
        input: inputText,
        questions: DECISION_QUESTIONS,
      });

      latencyMs = Date.now() - start;
      answers = (result.answers ?? {}) as Record<string, DecisionAnswerShape>;
      tokensInput = result.usage?.total_input_tokens ?? 0;
      engineUsed = modelName;
    } catch (err) {
      latencyMs = Date.now() - start;
      modelWarning =
        err instanceof Error
          ? `Gemini Decisions API fallback: ${err.message}`
          : "Gemini Decisions API unavailable; using trained statistical baseline.";
      engineUsed = "poisson-fallback";
    }
  } else {
    modelWarning = "No GEMINI_API_KEY configured — running trained Dixon-Coles Poisson baseline.";
  }

  // Map every hardcoded betting option to its calibrated probability
  const picks: PickPrediction[] = BETTING_OPTIONS.map((opt) => {
    const rawBase = baselineMap[opt.id] ?? 0.5;
    const baseProb = Math.max(0.005, Math.min(0.995, applyTemperatureScale(rawBase, tempScale)));
    let geminiProb: number | null = null;
    let geminiConfidence: number | null = null;

    if (answers && answers[opt.questionKey]) {
      const ans = answers[opt.questionKey];
      if (opt.questionType === "noul" && typeof ans.noul === "number") {
        // NOTE: gemini-decision-2 spans full [0, 1] — do NOT assume [0.01, 0.99]
        const pYes = Math.max(0, Math.min(1, ans.noul));
        geminiProb = opt.noulSide === "no" ? 1 - pYes : pYes;
        geminiConfidence =
          typeof ans.confidence === "number"
            ? ans.confidence
            : Math.max(pYes, 1 - pYes);
      } else if (opt.questionType === "choice" && ans.probabilities) {
        if (opt.choiceKey === "not_draw") {
          const pDraw = ans.probabilities["draw"] ?? 0.26;
          geminiProb = Math.max(0, Math.min(1, 1 - pDraw));
        } else if (opt.choiceKey && typeof ans.probabilities[opt.choiceKey] === "number") {
          geminiProb = Math.max(0, Math.min(1, ans.probabilities[opt.choiceKey]));
        }
        if (geminiProb !== null) {
          geminiConfidence =
            typeof ans.confidence === "number" ? ans.confidence : geminiProb;
        }
      }
    }

    const finalProb =
      geminiProb !== null
        ? Math.max(0.005, Math.min(0.995, blendWeight * geminiProb + (1 - blendWeight) * baseProb))
        : baseProb;

    const confidence =
      geminiConfidence !== null
        ? Math.max(0.01, Math.min(0.999, blendWeight * geminiConfidence + (1 - blendWeight) * computeConfidenceFromOption(opt, baseProb)))
        : computeConfidenceFromOption(opt, baseProb);

    const fairOdds = finalProb > 0 ? Number((1 / finalProb).toFixed(2)) : 99.0;
    const edgeDelta = geminiProb !== null ? geminiProb - baseProb : 0;

    return {
      optionId: opt.id,
      category: opt.category,
      market: opt.market,
      label: opt.label,
      shortCode: opt.shortCode,
      description: opt.description,
      tier: opt.tier,
      probability: Number(finalProb.toFixed(4)),
      confidence: Number(confidence.toFixed(4)),
      geminiProb: geminiProb !== null ? Number(geminiProb.toFixed(4)) : null,
      baselineProb: Number(baseProb.toFixed(4)),
      fairOdds,
      riskTier: riskTierForProb(finalProb),
      edgeDelta: Number(edgeDelta.toFixed(4)),
    };
  });

  // Sort picks STRICTLY from highest probability to lowest
  picks.sort((a, b) => b.probability - a.probability);

  // Extract rubric scores if Gemini returned them
  const compAns = answers?.["competitiveness_score"];
  const tempoAns = answers?.["goal_tempo_score"];

  const competitiveness =
    compAns && typeof compAns.score === "number"
      ? {
          score: Number(compAns.score.toFixed(2)),
          confidence: Number((compAns.confidence ?? 0.5).toFixed(3)),
          labels: ["Mismatch", "Clear Edge", "Moderate", "Coin-Flip"],
        }
      : {
          score: Number(Math.max(0, Math.min(3, 3 - Math.abs(lambdaHome - lambdaAway) * 2.1)).toFixed(2)),
          confidence: 0.72,
          labels: ["Mismatch", "Clear Edge", "Moderate", "Coin-Flip"],
        };

  const goalTempo =
    tempoAns && typeof tempoAns.score === "number"
      ? {
          score: Number(tempoAns.score.toFixed(2)),
          confidence: Number((tempoAns.confidence ?? 0.5).toFixed(3)),
          labels: ["Cagey", "Balanced", "Open", "Thriller"],
        }
      : {
          score: Number(Math.max(0, Math.min(3, lambdaHome + lambdaAway - 1.1)).toFixed(2)),
          confidence: 0.7,
          labels: ["Cagey", "Balanced", "Open", "Thriller"],
        };

  const slimProfile = (p: TeamProfile | null) =>
    p
      ? {
          played: p.played,
          wins: p.wins,
          draws: p.draws,
          losses: p.losses,
          goalsFor: p.goalsFor,
          goalsAgainst: p.goalsAgainst,
          attackStrength: p.attackStrength,
          defenseStrength: p.defenseStrength,
          recentForm: p.recentForm,
          last5Points: p.last5Points,
          bttsRate: p.bttsRate,
          over25Rate: p.over25Rate,
        }
      : null;

  return {
    fixture,
    expectedHomeGoals: Number(lambdaHome.toFixed(2)),
    expectedAwayGoals: Number(lambdaAway.toFixed(2)),
    expectedTotalGoals: Number((lambdaHome + lambdaAway).toFixed(2)),
    modelEngine: engineUsed,
    modelWarning,
    geminiTokensInput: tokensInput,
    geminiLatencyMs: latencyMs,
    homeProfile: slimProfile(homeProfile),
    awayProfile: slimProfile(awayProfile),
    h2hSummary: h2h,
    fewShotCount: exemplars.length,
    topPick: picks[0],
    picks,
    rubricScores: {
      competitiveness,
      goalTempo,
    },
  };
}
