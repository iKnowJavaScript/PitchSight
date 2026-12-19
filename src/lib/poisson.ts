import type { BettingOption, LeaguePriors, TeamProfile } from "./types";

const MAX_GOALS = 8;

function factorial(n: number): number {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

function poissonPMF(k: number, lambda: number): number {
  const safeLambda = Math.max(0.05, lambda);
  return (Math.pow(safeLambda, k) * Math.exp(-safeLambda)) / factorial(k);
}

/**
 * Dixon-Coles low-score correlation adjustment (rho ≈ -0.09 gives slightly
 * more realistic 0-0, 1-0, 0-1, 1-1 probabilities in football).
 */
function dixonColesTau(h: number, a: number, lh: number, la: number, rho = -0.08): number {
  if (h === 0 && a === 0) return Math.max(0.5, 1 - lh * la * rho);
  if (h === 0 && a === 1) return Math.max(0.5, 1 + lh * rho);
  if (h === 1 && a === 0) return Math.max(0.5, 1 + la * rho);
  if (h === 1 && a === 1) return Math.max(0.5, 1 - rho);
  return 1;
}

export function buildScoreMatrix(lambdaHome: number, lambdaAway: number): number[][] {
  const matrix: number[][] = [];
  let sum = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    const row: number[] = [];
    for (let a = 0; a <= MAX_GOALS; a++) {
      const p = poissonPMF(h, lambdaHome) * poissonPMF(a, lambdaAway) * dixonColesTau(h, a, lambdaHome, lambdaAway);
      row.push(p);
      sum += p;
    }
    matrix.push(row);
  }
  if (sum > 0) {
    for (let h = 0; h <= MAX_GOALS; h++) {
      for (let a = 0; a <= MAX_GOALS; a++) {
        matrix[h][a] /= sum;
      }
    }
  }
  return matrix;
}

/**
 * Compute expected goals (lambdaHome, lambdaAway) from trained league priors + team profiles.
 */
export function estimateExpectedGoals(
  homeProfile: TeamProfile | null,
  awayProfile: TeamProfile | null,
  priors: LeaguePriors
): { lambdaHome: number; lambdaAway: number } {
  const avgH = Math.max(0.8, Math.min(2.6, priors.avgHomeGoals || 1.54));
  const avgA = Math.max(0.6, Math.min(2.3, priors.avgAwayGoals || 1.2));

  // Blend venue-specific strength with overall strength for stability on small samples
  const hAtk = homeProfile
    ? 0.55 * homeProfile.homeAttackStrength + 0.45 * homeProfile.attackStrength
    : 1.0;
  const hDef = homeProfile
    ? 0.55 * homeProfile.homeDefenseStrength + 0.45 * homeProfile.defenseStrength
    : 1.0;
  const aAtk = awayProfile
    ? 0.55 * awayProfile.awayAttackStrength + 0.45 * awayProfile.attackStrength
    : 1.0;
  const aDef = awayProfile
    ? 0.55 * awayProfile.awayDefenseStrength + 0.45 * awayProfile.defenseStrength
    : 1.0;

  // Small form momentum adjustment based on last 5 PPG (neutral = 1.35)
  const hFormMult = homeProfile && homeProfile.recentForm.length >= 3
    ? 1 + ((homeProfile.last5Points / homeProfile.recentForm.slice(-5).length) - 1.35) * 0.055
    : 1.0;
  const aFormMult = awayProfile && awayProfile.recentForm.length >= 3
    ? 1 + ((awayProfile.last5Points / awayProfile.recentForm.slice(-5).length) - 1.35) * 0.055
    : 1.0;

  const rawHome = avgH * hAtk * aDef * hFormMult;
  const rawAway = avgA * aAtk * hDef * aFormMult;

  return {
    lambdaHome: Math.max(0.28, Math.min(4.2, rawHome)),
    lambdaAway: Math.max(0.22, Math.min(3.8, rawAway)),
  };
}

function sumMatrix(m: number[][], pred: (h: number, a: number) => boolean): number {
  let s = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    for (let a = 0; a <= MAX_GOALS; a++) {
      if (pred(h, a)) s += m[h][a];
    }
  }
  return Math.max(0.001, Math.min(0.999, s));
}

function poissonOverProb(threshold: number, lambda: number): number {
  let under = 0;
  const kMax = Math.floor(threshold);
  for (let k = 0; k <= kMax; k++) {
    under += poissonPMF(k, lambda);
  }
  return Math.max(0.001, Math.min(0.999, 1 - under));
}

export function computeBaselineProbabilities(
  lambdaHome: number,
  lambdaAway: number,
  priors: LeaguePriors
): Record<string, number> {
  const ft = buildScoreMatrix(lambdaHome, lambdaAway);
  // First half carries ~44% of total goals historically
  const htLambdaH = lambdaHome * 0.44;
  const htLambdaA = lambdaAway * 0.44;
  const ht = buildScoreMatrix(htLambdaH, htLambdaA);
  // Second half carries ~56%
  const sh = buildScoreMatrix(lambdaHome * 0.56, lambdaAway * 0.56);

  const pHome = sumMatrix(ft, (h, a) => h > a);
  const pDraw = sumMatrix(ft, (h, a) => h === a);
  const pAway = sumMatrix(ft, (h, a) => h < a);
  const pNotDraw = Math.max(0.01, pHome + pAway);

  const pHtHome = sumMatrix(ht, (h, a) => h > a);
  const pHtDraw = sumMatrix(ht, (h, a) => h === a);
  const pHtAway = sumMatrix(ht, (h, a) => h < a);

  // Compute HT/FT via independent 1H + 2H convolution (compact loop up to 5 goals/half)
  let htft11 = 0, htftX1 = 0, htftXX = 0, htftX2 = 0, htft22 = 0;
  let high2H = 0;
  for (let h1 = 0; h1 <= 4; h1++) {
    for (let a1 = 0; a1 <= 4; a1++) {
      const p1 = ht[h1][a1];
      if (p1 < 1e-5) continue;
      for (let h2 = 0; h2 <= 4; h2++) {
        for (let a2 = 0; a2 <= 4; a2++) {
          const p = p1 * sh[h2][a2];
          if (h2 + a2 > h1 + a1) high2H += p;
          const ftH = h1 + h2;
          const ftA = a1 + a2;
          if (h1 > a1 && ftH > ftA) htft11 += p;
          else if (h1 === a1 && ftH > ftA) htftX1 += p;
          else if (h1 === a1 && ftH === ftA) htftXX += p;
          else if (h1 === a1 && ftH < ftA) htftX2 += p;
          else if (h1 < a1 && ftH < ftA) htft22 += p;
        }
      }
    }
  }

  const pZeroZero = ft[0][0];
  const pNotZeroZero = Math.max(0.01, 1 - pZeroZero);
  const firstGoalHome = (lambdaHome / (lambdaHome + lambdaAway)) * pNotZeroZero;
  const firstGoalAway = (lambdaAway / (lambdaHome + lambdaAway)) * pNotZeroZero;

  const avgCorners = priors.avgCorners || 9.8;
  const avgCards = priors.avgCards || 4.2;
  // Slightly scale corners by total xG
  const cornerLambda = Math.max(6.5, Math.min(13.5, avgCorners + (lambdaHome + lambdaAway - 2.75) * 0.65));
  const cardLambda = Math.max(2.6, Math.min(6.2, avgCards));

  const map: Record<string, number> = {
    // 1X2
    "1x2_home": pHome,
    "1x2_draw": pDraw,
    "1x2_away": pAway,
    // Double Chance
    dc_1x: Math.min(0.995, pHome + pDraw),
    dc_12: Math.min(0.995, pHome + pAway),
    dc_x2: Math.min(0.995, pDraw + pAway),
    // DNB
    dnb_home: pHome / pNotDraw,
    dnb_away: pAway / pNotDraw,
    // BTTS
    btts_yes: sumMatrix(ft, (h, a) => h >= 1 && a >= 1),
    btts_no: sumMatrix(ft, (h, a) => h === 0 || a === 0),
    // Over/Under
    ou_05_over: sumMatrix(ft, (h, a) => h + a >= 1),
    ou_05_under: sumMatrix(ft, (h, a) => h + a === 0),
    ou_15_over: sumMatrix(ft, (h, a) => h + a >= 2),
    ou_15_under: sumMatrix(ft, (h, a) => h + a <= 1),
    ou_25_over: sumMatrix(ft, (h, a) => h + a >= 3),
    ou_25_under: sumMatrix(ft, (h, a) => h + a <= 2),
    ou_35_over: sumMatrix(ft, (h, a) => h + a >= 4),
    ou_35_under: sumMatrix(ft, (h, a) => h + a <= 3),
    ou_45_over: sumMatrix(ft, (h, a) => h + a >= 5),
    ou_45_under: sumMatrix(ft, (h, a) => h + a <= 4),
    // Team Totals
    home_o05: sumMatrix(ft, (h) => h >= 1),
    home_o15: sumMatrix(ft, (h) => h >= 2),
    home_u15: sumMatrix(ft, (h) => h <= 1),
    home_o25: sumMatrix(ft, (h) => h >= 3),
    away_o05: sumMatrix(ft, (_, a) => a >= 1),
    away_o15: sumMatrix(ft, (_, a) => a >= 2),
    away_u15: sumMatrix(ft, (_, a) => a <= 1),
    away_o25: sumMatrix(ft, (_, a) => a >= 3),
    // Asian Handicap
    ah_home_m15: sumMatrix(ft, (h, a) => h - a >= 2),
    ah_home_m05: pHome,
    ah_home_p05: Math.min(0.995, pHome + pDraw),
    ah_home_p15: sumMatrix(ft, (h, a) => h - a >= -1),
    ah_away_m15: sumMatrix(ft, (h, a) => a - h >= 2),
    ah_away_p15: sumMatrix(ft, (h, a) => a - h >= -1),
    // European Handicap -1
    eh_m1_home: sumMatrix(ft, (h, a) => h - a >= 2),
    eh_m1_draw: sumMatrix(ft, (h, a) => h - a === 1),
    eh_m1_away: sumMatrix(ft, (h, a) => h <= a),
    // Halftime & HT/FT
    ht_home: pHtHome,
    ht_draw: pHtDraw,
    ht_away: pHtAway,
    ht_o05: sumMatrix(ht, (h, a) => h + a >= 1),
    ht_o15: sumMatrix(ht, (h, a) => h + a >= 2),
    htft_11: Math.max(0.01, Math.min(0.95, htft11)),
    htft_x1: Math.max(0.01, Math.min(0.95, htftX1)),
    htft_xx: Math.max(0.01, Math.min(0.95, htftXX)),
    htft_x2: Math.max(0.01, Math.min(0.95, htftX2)),
    htft_22: Math.max(0.01, Math.min(0.95, htft22)),
    highest_half_2h: Math.max(0.15, Math.min(0.85, high2H)),
    // Goal Bands & Odd/Even
    band_0_1: sumMatrix(ft, (h, a) => h + a <= 1),
    band_2_3: sumMatrix(ft, (h, a) => h + a >= 2 && h + a <= 3),
    band_4_5: sumMatrix(ft, (h, a) => h + a >= 4 && h + a <= 5),
    band_6p: sumMatrix(ft, (h, a) => h + a >= 6),
    goals_odd: sumMatrix(ft, (h, a) => (h + a) % 2 === 1),
    goals_even: sumMatrix(ft, (h, a) => (h + a) % 2 === 0),
    // Clean Sheet & Win to Nil
    home_cs: sumMatrix(ft, (_, a) => a === 0),
    away_cs: sumMatrix(ft, (h) => h === 0),
    home_wtn: sumMatrix(ft, (h, a) => h >= 1 && a === 0),
    away_wtn: sumMatrix(ft, (h, a) => a >= 1 && h === 0),
    // Combos
    combo_1_o25: sumMatrix(ft, (h, a) => h > a && h + a >= 3),
    combo_1_btts: sumMatrix(ft, (h, a) => h > a && h >= 1 && a >= 1),
    combo_2_o25: sumMatrix(ft, (h, a) => h < a && h + a >= 3),
    combo_2_btts: sumMatrix(ft, (h, a) => h < a && h >= 1 && a >= 1),
    combo_1x_o15: sumMatrix(ft, (h, a) => h >= a && h + a >= 2),
    combo_1x_u35: sumMatrix(ft, (h, a) => h >= a && h + a <= 3),
    combo_x2_u35: sumMatrix(ft, (h, a) => h <= a && h + a <= 3),
    // First Goal & Side Markets
    fg_home: Math.max(0.05, Math.min(0.92, firstGoalHome)),
    fg_away: Math.max(0.05, Math.min(0.92, firstGoalAway)),
    corners_o85: poissonOverProb(8.5, cornerLambda),
    corners_o95: poissonOverProb(9.5, cornerLambda),
    corners_u105: 1 - poissonOverProb(10.5, cornerLambda),
    cards_o35: poissonOverProb(3.5, cardLambda),
    cards_u45: 1 - poissonOverProb(4.5, cardLambda),
    penalty_yes: 0.27, // Historical top-5 Europe penalty rate ~27%/match
    red_card_yes: 0.14, // Historical top-5 Europe red card rate ~14%/match
  };

  // Correct Scores
  for (const score of ["1-0", "2-0", "2-1", "3-1", "0-0", "1-1", "2-2", "0-1", "0-2", "1-2"]) {
    const [hs, as] = score.split("-").map(Number);
    map[`cs_${hs}_${as}`] = Math.max(0.005, Math.min(0.35, ft[hs][as]));
  }

  return map;
}

export function applyTemperatureScale(prob: number, temperature: number): number {
  const clamped = Math.max(0.001, Math.min(0.999, prob));
  const logit = Math.log(clamped / (1 - clamped));
  const scaled = logit / Math.max(0.5, Math.min(2.0, temperature));
  return 1 / (1 + Math.exp(-scaled));
}

export function riskTierForProb(p: number): "Lock" | "Strong" | "Value" | "Moderate" | "Longshot" {
  if (p >= 0.80) return "Lock";
  if (p >= 0.68) return "Strong";
  if (p >= 0.56) return "Value";
  if (p >= 0.40) return "Moderate";
  return "Longshot";
}

export function computeConfidenceFromOption(opt: BettingOption, p: number): number {
  if (opt.questionType === "noul") {
    return Math.max(p, 1 - p);
  }
  return p;
}
