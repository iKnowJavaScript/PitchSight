import { getLeagueInfo } from "./leagues";
import { buildScoreMatrix, estimateExpectedGoals } from "./poisson";
import type {
  CalibrationMetrics,
  HistoricalMatch,
  LeagueCode,
  LeaguePriors,
  TeamProfile,
  TrainingState,
} from "./types";

export function defaultLeaguePriors(league: LeagueCode): LeaguePriors {
  const info = getLeagueInfo(league);
  const avgH = info.defaultHomeGoals;
  const avgA = info.defaultAwayGoals;
  return {
    league,
    matchesCount: 0,
    avgHomeGoals: avgH,
    avgAwayGoals: avgA,
    avgTotalGoals: avgH + avgA,
    homeWinRate: 0.44,
    drawRate: 0.26,
    awayWinRate: 0.30,
    bttsRate: 0.53,
    over15Rate: 0.76,
    over25Rate: 0.52,
    over35Rate: 0.30,
    homeCleanSheetRate: 0.29,
    awayCleanSheetRate: 0.21,
    avgCorners: info.defaultCorners,
    avgCards: info.defaultCards,
  };
}

function computeLeaguePriors(league: LeagueCode, matches: HistoricalMatch[]): LeaguePriors {
  if (matches.length === 0) return defaultLeaguePriors(league);

  const n = matches.length;
  const info = getLeagueInfo(league);
  let sumH = 0, sumA = 0;
  let hw = 0, dr = 0, aw = 0;
  let btts = 0, o15 = 0, o25 = 0, o35 = 0;
  let hcs = 0, acs = 0;
  let cornerSum = 0, cornerCnt = 0;
  let cardSum = 0, cardCnt = 0;

  for (const m of matches) {
    sumH += m.homeGoals;
    sumA += m.awayGoals;
    const tot = m.homeGoals + m.awayGoals;
    if (m.result === "H") hw++;
    else if (m.result === "D") dr++;
    else aw++;
    if (m.homeGoals > 0 && m.awayGoals > 0) btts++;
    if (tot >= 2) o15++;
    if (tot >= 3) o25++;
    if (tot >= 4) o35++;
    if (m.awayGoals === 0) hcs++;
    if (m.homeGoals === 0) acs++;
    if (m.homeCorners != null && m.awayCorners != null) {
      cornerSum += m.homeCorners + m.awayCorners;
      cornerCnt++;
    }
    if (m.homeCards != null && m.awayCards != null) {
      cardSum += m.homeCards + m.awayCards;
      cardCnt++;
    }
  }

  // Empirical Bayes smoothing toward league defaults when sample is modest
  const weight = n / (n + 15);
  const avgHomeGoals = weight * (sumH / n) + (1 - weight) * info.defaultHomeGoals;
  const avgAwayGoals = weight * (sumA / n) + (1 - weight) * info.defaultAwayGoals;

  return {
    league,
    matchesCount: n,
    avgHomeGoals: Number(avgHomeGoals.toFixed(3)),
    avgAwayGoals: Number(avgAwayGoals.toFixed(3)),
    avgTotalGoals: Number((avgHomeGoals + avgAwayGoals).toFixed(3)),
    homeWinRate: hw / n,
    drawRate: dr / n,
    awayWinRate: aw / n,
    bttsRate: btts / n,
    over15Rate: o15 / n,
    over25Rate: o25 / n,
    over35Rate: o35 / n,
    homeCleanSheetRate: hcs / n,
    awayCleanSheetRate: acs / n,
    avgCorners: cornerCnt >= 5 ? cornerSum / cornerCnt : info.defaultCorners,
    avgCards: cardCnt >= 5 ? cardSum / cardCnt : info.defaultCards,
  };
}

function teamKey(league: LeagueCode, id: string): string {
  return `${league}:${id}`;
}

export function findTeamProfile(
  state: TrainingState | null,
  league: LeagueCode,
  teamId: string,
  teamName: string
): TeamProfile | null {
  if (!state) return null;
  const direct = state.teamProfiles[teamKey(league, teamId)];
  if (direct) return direct;
  const lower = teamName.toLowerCase();
  for (const prof of Object.values(state.teamProfiles)) {
    if (prof.name.toLowerCase() === lower) return prof;
  }
  return null;
}

function buildTeamProfiles(
  matches: HistoricalMatch[],
  priorsByLeague: Record<string, LeaguePriors>
): Record<string, TeamProfile> {
  // Sort oldest -> newest so recentForm ends with the newest match
  const sorted = [...matches].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  interface Accum {
    id: string;
    name: string;
    league: LeagueCode;
    homePlayed: number;
    homeWins: number;
    homeDraws: number;
    homeLosses: number;
    homeGF: number;
    homeGA: number;
    awayPlayed: number;
    awayWins: number;
    awayDraws: number;
    awayLosses: number;
    awayGF: number;
    awayGA: number;
    btts: number;
    o25: number;
    cs: number;
    recent: TeamProfile["lastMatches"];
  }

  const accums = new Map<string, Accum>();

  function getOrCreate(league: LeagueCode, id: string, name: string): Accum {
    const key = teamKey(league, id);
    let a = accums.get(key);
    if (!a) {
      a = {
        id,
        name,
        league,
        homePlayed: 0, homeWins: 0, homeDraws: 0, homeLosses: 0, homeGF: 0, homeGA: 0,
        awayPlayed: 0, awayWins: 0, awayDraws: 0, awayLosses: 0, awayGF: 0, awayGA: 0,
        btts: 0, o25: 0, cs: 0,
        recent: [],
      };
      accums.set(key, a);
    }
    return a;
  }

  for (const m of sorted) {
    const h = getOrCreate(m.league, m.homeId, m.homeName);
    const a = getOrCreate(m.league, m.awayId, m.awayName);
    const tot = m.homeGoals + m.awayGoals;
    const isBtts = m.homeGoals > 0 && m.awayGoals > 0;
    const isO25 = tot >= 3;

    h.homePlayed++;
    h.homeGF += m.homeGoals;
    h.homeGA += m.awayGoals;
    if (isBtts) h.btts++;
    if (isO25) h.o25++;
    if (m.awayGoals === 0) h.cs++;
    const hRes: "W" | "D" | "L" = m.result === "H" ? "W" : m.result === "D" ? "D" : "L";
    if (hRes === "W") h.homeWins++;
    else if (hRes === "D") h.homeDraws++;
    else h.homeLosses++;
    h.recent.push({
      date: m.date,
      opponent: m.awayName,
      venue: "H",
      gf: m.homeGoals,
      ga: m.awayGoals,
      res: hRes,
    });

    a.awayPlayed++;
    a.awayGF += m.awayGoals;
    a.awayGA += m.homeGoals;
    if (isBtts) a.btts++;
    if (isO25) a.o25++;
    if (m.homeGoals === 0) a.cs++;
    const aRes: "W" | "D" | "L" = m.result === "A" ? "W" : m.result === "D" ? "D" : "L";
    if (aRes === "W") a.awayWins++;
    else if (aRes === "D") a.awayDraws++;
    else a.awayLosses++;
    a.recent.push({
      date: m.date,
      opponent: m.homeName,
      venue: "A",
      gf: m.awayGoals,
      ga: m.homeGoals,
      res: aRes,
    });
  }

  const profiles: Record<string, TeamProfile> = {};
  const priorK = 5; // Shrinkage pseudo-matches toward league average

  for (const [key, acc] of accums.entries()) {
    const priors = priorsByLeague[acc.league] ?? defaultLeaguePriors(acc.league);
    const played = acc.homePlayed + acc.awayPlayed;
    const wins = acc.homeWins + acc.awayWins;
    const draws = acc.homeDraws + acc.awayDraws;
    const losses = acc.homeLosses + acc.awayLosses;
    const gf = acc.homeGF + acc.awayGF;
    const ga = acc.homeGA + acc.awayGA;

    const leagueAvgSingle = (priors.avgHomeGoals + priors.avgAwayGoals) / 2 || 1.37;
    const atkRate = (gf + priorK * leagueAvgSingle) / (played + priorK);
    const defRate = (ga + priorK * leagueAvgSingle) / (played + priorK);

    const hAtkRate = (acc.homeGF + 4 * priors.avgHomeGoals) / (acc.homePlayed + 4);
    const hDefRate = (acc.homeGA + 4 * priors.avgAwayGoals) / (acc.homePlayed + 4);
    const aAtkRate = (acc.awayGF + 4 * priors.avgAwayGoals) / (acc.awayPlayed + 4);
    const aDefRate = (acc.awayGA + 4 * priors.avgHomeGoals) / (acc.awayPlayed + 4);

    const last5 = acc.recent.slice(-5);
    const last5GF = last5.reduce((s, x) => s + x.gf, 0);
    const last5GA = last5.reduce((s, x) => s + x.ga, 0);
    const last5Points = last5.reduce((s, x) => s + (x.res === "W" ? 3 : x.res === "D" ? 1 : 0), 0);

    profiles[key] = {
      id: acc.id,
      name: acc.name,
      league: acc.league,
      played,
      wins,
      draws,
      losses,
      points: wins * 3 + draws,
      goalsFor: gf,
      goalsAgainst: ga,
      homePlayed: acc.homePlayed,
      homeWins: acc.homeWins,
      homeDraws: acc.homeDraws,
      homeLosses: acc.homeLosses,
      homeGF: acc.homeGF,
      homeGA: acc.homeGA,
      awayPlayed: acc.awayPlayed,
      awayWins: acc.awayWins,
      awayDraws: acc.awayDraws,
      awayLosses: acc.awayLosses,
      awayGF: acc.awayGF,
      awayGA: acc.awayGA,
      attackStrength: Number(Math.max(0.45, Math.min(2.0, atkRate / leagueAvgSingle)).toFixed(3)),
      defenseStrength: Number(Math.max(0.45, Math.min(2.0, defRate / leagueAvgSingle)).toFixed(3)),
      homeAttackStrength: Number(Math.max(0.45, Math.min(2.1, hAtkRate / priors.avgHomeGoals)).toFixed(3)),
      homeDefenseStrength: Number(Math.max(0.45, Math.min(2.1, hDefRate / priors.avgAwayGoals)).toFixed(3)),
      awayAttackStrength: Number(Math.max(0.45, Math.min(2.1, aAtkRate / priors.avgAwayGoals)).toFixed(3)),
      awayDefenseStrength: Number(Math.max(0.45, Math.min(2.1, aDefRate / priors.avgHomeGoals)).toFixed(3)),
      bttsRate: played ? acc.btts / played : priors.bttsRate,
      over25Rate: played ? acc.o25 / played : priors.over25Rate,
      cleanSheetRate: played ? acc.cs / played : 0.25,
      recentForm: acc.recent.slice(-6).map((x) => x.res),
      last5GF,
      last5GA,
      last5Points,
      lastMatches: acc.recent.slice(-8).reverse(),
    };
  }

  return profiles;
}

/**
 * Walk-forward backtest calibration: evaluates chronological predictions on the newest
 * 35% of historical matches to compute Brier Score, Log Loss, Accuracy, and learn
 * optimal temperature scaling to keep probabilities sharply calibrated.
 */
function runWalkForwardCalibration(
  matches: HistoricalMatch[],
  priorsByLeague: Record<string, LeaguePriors>
): CalibrationMetrics {
  const sorted = [...matches].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  if (sorted.length < 16) {
    return {
      sampleSize: sorted.length,
      brierScore1X2: 0.59,
      logLoss1X2: 1.02,
      accuracy1X2: 0.48,
      brierScoreBTTS: 0.24,
      accuracyBTTS: 0.55,
      brierScoreO25: 0.24,
      accuracyO25: 0.55,
      temperatureScale: 1.0,
      trainedAt: new Date().toISOString(),
    };
  }

  const splitIdx = Math.floor(sorted.length * 0.65);
  const trainSet = sorted.slice(0, splitIdx);
  const testSet = sorted.slice(splitIdx);
  const trainProfiles = buildTeamProfiles(trainSet, priorsByLeague);

  let brier1x2 = 0, ll1x2 = 0, hits1x2 = 0;
  let brierBTTS = 0, hitsBTTS = 0;
  let brierO25 = 0, hitsO25 = 0;

  const evalRows: Array<{ pH: number; pD: number; pA: number; y: "H" | "D" | "A" }> = [];

  for (const m of testSet) {
    const priors = priorsByLeague[m.league] ?? defaultLeaguePriors(m.league);
    const hp = trainProfiles[teamKey(m.league, m.homeId)] ?? null;
    const ap = trainProfiles[teamKey(m.league, m.awayId)] ?? null;
    const { lambdaHome, lambdaAway } = estimateExpectedGoals(hp, ap, priors);
    const mat = buildScoreMatrix(lambdaHome, lambdaAway);

    let pH = 0, pD = 0, pA = 0, pBTTS = 0, pO25 = 0;
    for (let h = 0; h <= 8; h++) {
      for (let a = 0; a <= 8; a++) {
        const p = mat[h][a];
        if (h > a) pH += p;
        else if (h === a) pD += p;
        else pA += p;
        if (h > 0 && a > 0) pBTTS += p;
        if (h + a >= 3) pO25 += p;
      }
    }

    evalRows.push({ pH, pD, pA, y: m.result });

    const yH = m.result === "H" ? 1 : 0;
    const yD = m.result === "D" ? 1 : 0;
    const yA = m.result === "A" ? 1 : 0;
    brier1x2 += (pH - yH) ** 2 + (pD - yD) ** 2 + (pA - yA) ** 2;

    const pActual = Math.max(0.01, m.result === "H" ? pH : m.result === "D" ? pD : pA);
    ll1x2 -= Math.log(pActual);

    const predResult = pH >= pD && pH >= pA ? "H" : pA >= pD ? "A" : "D";
    if (predResult === m.result) hits1x2++;

    const actualBTTS = m.homeGoals > 0 && m.awayGoals > 0 ? 1 : 0;
    brierBTTS += (pBTTS - actualBTTS) ** 2;
    if ((pBTTS >= 0.5 ? 1 : 0) === actualBTTS) hitsBTTS++;

    const actualO25 = m.homeGoals + m.awayGoals >= 3 ? 1 : 0;
    brierO25 += (pO25 - actualO25) ** 2;
    if ((pO25 >= 0.5 ? 1 : 0) === actualO25) hitsO25++;
  }

  // Grid-search temperature T in [0.75, 1.45] minimizing 1X2 log loss
  let bestT = 1.0;
  let bestLL = Infinity;
  for (let T = 0.75; T <= 1.451; T += 0.05) {
    let ll = 0;
    for (const r of evalRows) {
      const zH = Math.log(Math.max(1e-4, r.pH)) / T;
      const zD = Math.log(Math.max(1e-4, r.pD)) / T;
      const zA = Math.log(Math.max(1e-4, r.pA)) / T;
      const mx = Math.max(zH, zD, zA);
      const eH = Math.exp(zH - mx);
      const eD = Math.exp(zD - mx);
      const eA = Math.exp(zA - mx);
      const s = eH + eD + eA;
      const pTrue = r.y === "H" ? eH / s : r.y === "D" ? eD / s : eA / s;
      ll -= Math.log(Math.max(1e-4, pTrue));
    }
    if (ll < bestLL) {
      bestLL = ll;
      bestT = Number(T.toFixed(2));
    }
  }

  const n = testSet.length;
  return {
    sampleSize: n,
    brierScore1X2: Number((brier1x2 / n).toFixed(4)),
    logLoss1X2: Number((ll1x2 / n).toFixed(4)),
    accuracy1X2: Number((hits1x2 / n).toFixed(4)),
    brierScoreBTTS: Number((brierBTTS / n).toFixed(4)),
    accuracyBTTS: Number((hitsBTTS / n).toFixed(4)),
    brierScoreO25: Number((brierO25 / n).toFixed(4)),
    accuracyO25: Number((hitsO25 / n).toFixed(4)),
    temperatureScale: bestT,
    trainedAt: new Date().toISOString(),
  };
}

export function buildTrainingState(
  matches: HistoricalMatch[],
  leagues: LeagueCode[],
  lookbackDays: number,
  provider: TrainingState["provider"]
): TrainingState {
  const byLeague = new Map<LeagueCode, HistoricalMatch[]>();
  for (const l of leagues) byLeague.set(l, []);
  for (const m of matches) {
    const arr = byLeague.get(m.league) ?? [];
    arr.push(m);
    byLeague.set(m.league, arr);
  }

  const leaguePriors: Record<string, LeaguePriors> = {};
  for (const l of leagues) {
    leaguePriors[l] = computeLeaguePriors(l, byLeague.get(l) ?? []);
  }

  const teamProfiles = buildTeamProfiles(matches, leaguePriors);
  const calibration = runWalkForwardCalibration(matches, leaguePriors);

  const sortedDates = matches
    .map((m) => new Date(m.date).getTime())
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);

  const fromDate = sortedDates.length
    ? new Date(sortedDates[0]).toISOString().slice(0, 10)
    : new Date(Date.now() - lookbackDays * 86400_000).toISOString().slice(0, 10);
  const toDate = sortedDates.length
    ? new Date(sortedDates[sortedDates.length - 1]).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  return {
    id: `model_${Date.now()}`,
    trainedAt: new Date().toISOString(),
    lookbackDays,
    leagues,
    totalMatches: matches.length,
    dateRange: { from: fromDate, to: toDate },
    provider,
    leaguePriors,
    teamProfiles,
    calibration,
    recentSample: [...matches]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 80),
  };
}

/**
 * Select the most informative labeled historical exemplars (few-shot in-context training)
 * for a given matchup: prioritizes matches involving either team + similar strength leagues.
 */
export function selectFewShotExemplars(
  allMatches: HistoricalMatch[],
  league: LeagueCode,
  homeName: string,
  awayName: string,
  limit = 16
): HistoricalMatch[] {
  const hLow = homeName.toLowerCase();
  const aLow = awayName.toLowerCase();

  const h2h: HistoricalMatch[] = [];
  const teamMatches: HistoricalMatch[] = [];
  const leagueRecent: HistoricalMatch[] = [];

  for (const m of allMatches) {
    const mh = m.homeName.toLowerCase();
    const ma = m.awayName.toLowerCase();
    const involvesH = mh === hLow || ma === hLow;
    const involvesA = mh === aLow || ma === aLow;
    if (involvesH && involvesA) h2h.push(m);
    else if (involvesH || involvesA) teamMatches.push(m);
    else if (m.league === league) leagueRecent.push(m);
  }

  const combined = [
    ...h2h.slice(0, 6),
    ...teamMatches.slice(0, 8),
    ...leagueRecent.slice(0, Math.max(0, limit - h2h.length - Math.min(8, teamMatches.length))),
  ];

  return combined.slice(0, limit);
}

export function buildH2HSummary(
  allMatches: HistoricalMatch[],
  homeName: string,
  awayName: string
) {
  const hLow = homeName.toLowerCase();
  const aLow = awayName.toLowerCase();
  const meetings = allMatches
    .filter((m) => {
      const mh = m.homeName.toLowerCase();
      const ma = m.awayName.toLowerCase();
      return (mh === hLow && ma === aLow) || (mh === aLow && ma === hLow);
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  let homeWins = 0, draws = 0, awayWins = 0, totalGoals = 0;
  for (const m of meetings) {
    totalGoals += m.homeGoals + m.awayGoals;
    const isSameOrder = m.homeName.toLowerCase() === hLow;
    if (m.result === "D") draws++;
    else if ((m.result === "H" && isSameOrder) || (m.result === "A" && !isSameOrder)) {
      homeWins++;
    } else {
      awayWins++;
    }
  }

  return {
    played: meetings.length,
    homeWins,
    draws,
    awayWins,
    avgGoals: meetings.length ? Number((totalGoals / meetings.length).toFixed(2)) : 0,
    recentMatches: meetings.slice(0, 5).map((m) => ({
      date: m.date.slice(0, 10),
      homeName: m.homeName,
      awayName: m.awayName,
      homeGoals: m.homeGoals,
      awayGoals: m.awayGoals,
    })),
  };
}
