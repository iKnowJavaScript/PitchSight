export type LeagueCode =
  | "eng.1"
  | "esp.1"
  | "ger.1"
  | "ita.1"
  | "fra.1"
  | "uefa.champions"
  | "uefa.europa"
  | "ned.1"
  | "por.1"
  | "usa.1";

export interface LeagueInfo {
  code: LeagueCode;
  name: string;
  shortName: string;
  country: string;
  badge: string;
  footballDataCode?: string;
  defaultHomeGoals: number;
  defaultAwayGoals: number;
  defaultCorners: number;
  defaultCards: number;
}

export interface TeamRef {
  id: string;
  name: string;
  shortName: string;
  abbreviation: string;
  logo?: string;
  form?: string[]; // Recent W / D / L (newest last)
}

/** Per-team match statistics as reported by ESPN (any field may be missing). */
export interface TeamStatLine {
  shots?: number;
  shotsOnTarget?: number;
  corners?: number;
  fouls?: number;
  possession?: number; // percentage 0-100
}

export interface MatchFixture {
  id: string;
  league: LeagueCode;
  leagueName: string;
  date: string; // ISO string
  kickoffLabel: string;
  status: "pre" | "in" | "post";
  statusDetail: string;
  venue?: string;
  home: TeamRef;
  away: TeamRef;
  homeScore?: number;
  awayScore?: number;
  homeHalfScore?: number;
  awayHalfScore?: number;
  homeStats?: TeamStatLine; // Actual stats, present for live / finished ESPN fixtures
  awayStats?: TeamStatLine;
  provider: "espn" | "football-data" | "sample";
}

export interface HistoricalMatch {
  id: string;
  league: LeagueCode;
  date: string; // ISO string
  homeId: string;
  homeName: string;
  awayId: string;
  awayName: string;
  homeGoals: number;
  awayGoals: number;
  homeHalfGoals?: number;
  awayHalfGoals?: number;
  homeCorners?: number;
  awayCorners?: number;
  homeCards?: number;
  awayCards?: number;
  homeStats?: TeamStatLine;
  awayStats?: TeamStatLine;
  result: "H" | "D" | "A";
  source: "espn" | "football-data" | "sample";
}

export interface TeamProfile {
  id: string;
  name: string;
  league: LeagueCode;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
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
  attackStrength: number; // Relative to league avg (1.0 = avg)
  defenseStrength: number; // Lower is better (1.0 = avg)
  homeAttackStrength: number;
  homeDefenseStrength: number;
  awayAttackStrength: number;
  awayDefenseStrength: number;
  bttsRate: number;
  over25Rate: number;
  cleanSheetRate: number;
  recentForm: ("W" | "D" | "L")[];
  last5GF: number;
  last5GA: number;
  last5Points: number;
  lastMatches: Array<{
    date: string;
    opponent: string;
    venue: "H" | "A";
    gf: number;
    ga: number;
    res: "W" | "D" | "L";
  }>;
}

export interface LeaguePriors {
  league: LeagueCode;
  matchesCount: number;
  avgHomeGoals: number;
  avgAwayGoals: number;
  avgTotalGoals: number;
  homeWinRate: number;
  drawRate: number;
  awayWinRate: number;
  bttsRate: number;
  over15Rate: number;
  over25Rate: number;
  over35Rate: number;
  homeCleanSheetRate: number;
  awayCleanSheetRate: number;
  avgCorners: number;
  avgCards: number;
}

export interface CalibrationMetrics {
  sampleSize: number;
  brierScore1X2: number;
  logLoss1X2: number;
  accuracy1X2: number;
  brierScoreBTTS: number;
  accuracyBTTS: number;
  brierScoreO25: number;
  accuracyO25: number;
  temperatureScale: number; // Learned Platt/temp scaling factor
  trainedAt: string;
}

export interface TrainingState {
  id: string;
  trainedAt: string;
  lookbackDays: number;
  leagues: LeagueCode[];
  totalMatches: number;
  dateRange: {
    from: string;
    to: string;
  };
  provider: "espn" | "football-data" | "mixed";
  leaguePriors: Record<string, LeaguePriors>;
  teamProfiles: Record<string, TeamProfile>;
  calibration: CalibrationMetrics;
  recentSample: HistoricalMatch[];
}

export type MarketCategory =
  | "1X2"
  | "Double Chance"
  | "Draw No Bet"
  | "BTTS"
  | "Over / Under Goals"
  | "Team Totals"
  | "Asian Handicap"
  | "European Handicap"
  | "Halftime & HT/FT"
  | "Goal Bands & Odd/Even"
  | "Clean Sheet & Win to Nil"
  | "Combos"
  | "Correct Score"
  | "First Goal & Side Markets";

export type DecisionQuestionType = "noul" | "choice" | "score";

export interface BettingOption {
  id: string;
  category: MarketCategory;
  market: string;
  label: string; // Display label e.g. "Home Win (1)", "Over 2.5 Goals"
  shortCode: string; // e.g. "1", "O2.5", "BTTS-Y"
  description: string;
  questionKey: string; // Key in Gemini Decisions API request
  questionType: DecisionQuestionType;
  choiceKey?: string; // If mapped from a choice question's probabilities
  noulSide?: "yes" | "no"; // If mapped from a noul question
  tier: "core" | "popular" | "exotic";
}

export interface PickPrediction {
  optionId: string;
  category: MarketCategory;
  market: string;
  label: string;
  shortCode: string;
  description: string;
  tier: "core" | "popular" | "exotic";
  probability: number; // Final calibrated probability [0, 1]
  confidence: number; // Confidence [0, 1]
  geminiProb: number | null; // Raw Gemini Decision API prob (null if fallback)
  baselineProb: number; // Historical Poisson/Dixon-Coles prob
  fairOdds: number; // 1 / probability
  riskTier: "Lock" | "Strong" | "Value" | "Moderate" | "Longshot";
  edgeDelta: number; // geminiProb - baselineProb (0 if fallback)
}

export interface MatchPrediction {
  fixture: MatchFixture;
  expectedHomeGoals: number;
  expectedAwayGoals: number;
  expectedTotalGoals: number;
  modelEngine: "gemini-decision-2" | "gemini-decision-1" | "poisson-fallback";
  modelWarning?: string;
  geminiTokensInput: number;
  geminiLatencyMs: number;
  homeProfile: Pick<
    TeamProfile,
    | "played"
    | "wins"
    | "draws"
    | "losses"
    | "goalsFor"
    | "goalsAgainst"
    | "attackStrength"
    | "defenseStrength"
    | "recentForm"
    | "last5Points"
    | "bttsRate"
    | "over25Rate"
  > | null;
  awayProfile: Pick<
    TeamProfile,
    | "played"
    | "wins"
    | "draws"
    | "losses"
    | "goalsFor"
    | "goalsAgainst"
    | "attackStrength"
    | "defenseStrength"
    | "recentForm"
    | "last5Points"
    | "bttsRate"
    | "over25Rate"
  > | null;
  h2hSummary: {
    played: number;
    homeWins: number;
    draws: number;
    awayWins: number;
    avgGoals: number;
    recentMatches: Array<{
      date: string;
      homeName: string;
      awayName: string;
      homeGoals: number;
      awayGoals: number;
    }>;
  };
  fewShotCount: number;
  pitchStats?: PitchStatsProjection | null; // Projected team stats; null when no stat history is cached
  topPick: PickPrediction;
  picks: PickPrediction[]; // Sorted highest probability to lowest
  rubricScores: {
    competitiveness: { score: number; confidence: number; labels: string[] } | null;
    goalTempo: { score: number; confidence: number; labels: string[] } | null;
  };
}

export type PitchStatKey = "possession" | "shots" | "shotsOnTarget" | "corners" | "fouls";

export interface PitchStatRow {
  key: PitchStatKey;
  label: string;
  home: number; // Projected value
  away: number;
  actualHome?: number; // Filled in for live / finished fixtures
  actualAway?: number;
}

export interface PitchStatsProjection {
  rows: PitchStatRow[];
  homeSample: number; // Cached matches with stats for the home team
  awaySample: number;
  leagueSample: number; // Cached matches with stats in this league
}

export interface RankedPickRow {
  rank: number;
  fixtureId: string;
  league: LeagueCode;
  leagueName: string;
  kickoffLabel: string;
  matchDate: string;
  status: MatchFixture["status"];
  statusDetail: string;
  homeName: string;
  homeLogo?: string;
  awayName: string;
  awayLogo?: string;
  expectedHomeGoals: number;
  expectedAwayGoals: number;
  modelEngine: MatchPrediction["modelEngine"];
  pick: PickPrediction;
}

export interface PredictResponse {
  date: string;
  league: string;
  providerUsed: "espn" | "football-data" | "mixed";
  engine: "gemini-decision-2" | "gemini-decision-1" | "poisson-fallback";
  geminiConfigured: boolean;
  blendWeight: number;
  totalMatches: number;
  totalPicks: number;
  trainingMeta: {
    totalHistoricalMatches: number;
    trainedAt: string | null;
    lookbackDays: number;
    brierScore1X2: number | null;
    accuracy1X2: number | null;
  };
  matches: MatchPrediction[]; // Sorted by topPick.probability DESC
  rankedPicks: RankedPickRow[]; // All picks across all matches sorted by probability DESC
  notice?: string;
  savedAt?: string; // ISO timestamp when this run was persisted to .data/predictions
}
