import fs from "fs";
import path from "path";
import type { HistoricalMatch, LeagueCode, PredictResponse, TrainingState } from "./types";

const DATA_DIR = path.join(process.cwd(), ".data");
const HISTORY_FILE = path.join(DATA_DIR, "history-cache.json");
const MODEL_FILE = path.join(DATA_DIR, "model-state.json");
const PREDICTIONS_DIR = path.join(DATA_DIR, "predictions");

function ensureDir(dir: string = DATA_DIR) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Write to a temp file then rename, so a crash mid-write never leaves a corrupt JSON file.
function writeFileAtomic(file: string, contents: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, contents, "utf8");
  fs.renameSync(tmp, file);
}

export interface HistoryCache {
  updatedAt: string;
  matches: HistoricalMatch[];
  queriedDates: Record<string, string>; // key: `${league}:${yyyymmdd}` -> ISO fetched timestamp
}

export function loadHistoryCache(): HistoryCache {
  try {
    ensureDir();
    if (!fs.existsSync(HISTORY_FILE)) {
      return { updatedAt: "", matches: [], queriedDates: {} };
    }
    const raw = fs.readFileSync(HISTORY_FILE, "utf8");
    const parsed = JSON.parse(raw) as HistoryCache;
    return {
      updatedAt: parsed.updatedAt ?? "",
      matches: Array.isArray(parsed.matches) ? parsed.matches : [],
      queriedDates: parsed.queriedDates ?? {},
    };
  } catch {
    return { updatedAt: "", matches: [], queriedDates: {} };
  }
}

export function saveHistoryCache(cache: HistoryCache): void {
  ensureDir();
  cache.updatedAt = new Date().toISOString();
  writeFileAtomic(HISTORY_FILE, JSON.stringify(cache));
}

export function mergeHistoricalMatches(
  existing: HistoricalMatch[],
  incoming: HistoricalMatch[]
): HistoricalMatch[] {
  const byId = new Map<string, HistoricalMatch>();
  for (const m of existing) byId.set(`${m.league}:${m.id}`, m);
  for (const m of incoming) byId.set(`${m.league}:${m.id}`, m);

  // The same game can arrive from ESPN and football-data.org under different ids.
  // Group by league + kickoff minute + score; where a group has both sources, keep the
  // ESPN copy (it carries match stats and ids that match ESPN fixtures).
  const groups = new Map<string, HistoricalMatch[]>();
  for (const m of byId.values()) {
    const key = `${m.league}:${m.date.slice(0, 16)}:${m.homeGoals}-${m.awayGoals}`;
    const list = groups.get(key);
    if (list) list.push(m);
    else groups.set(key, [m]);
  }
  const kept: HistoricalMatch[] = [];
  for (const list of groups.values()) {
    const espnCount = list.filter((m) => m.source === "espn").length;
    let fdToDrop = espnCount;
    for (const m of list) {
      if (m.source === "football-data" && fdToDrop > 0) {
        fdToDrop--;
        continue;
      }
      kept.push(m);
    }
  }

  return kept.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

export function loadTrainingState(): TrainingState | null {
  try {
    ensureDir();
    if (!fs.existsSync(MODEL_FILE)) return null;
    const raw = fs.readFileSync(MODEL_FILE, "utf8");
    return JSON.parse(raw) as TrainingState;
  } catch {
    return null;
  }
}

export function saveTrainingState(state: TrainingState): void {
  ensureDir();
  writeFileAtomic(MODEL_FILE, JSON.stringify(state, null, 2));
}

export function getCachedLeagueMatches(
  leagues: LeagueCode[],
  sinceDate?: Date
): HistoricalMatch[] {
  const cache = loadHistoryCache();
  const leagueSet = new Set<string>(leagues);
  const cutoff = sinceDate ? sinceDate.getTime() : 0;
  return cache.matches.filter(
    (m) => leagueSet.has(m.league) && new Date(m.date).getTime() >= cutoff
  );
}

// ---- Prediction runs: one file per date + league filter ----

function predictionFile(date: string, league: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[a-z0-9._-]+$/i.test(league)) return null;
  return path.join(PREDICTIONS_DIR, `${date}__${league}.json`);
}

export function savePredictionRun(run: PredictResponse): PredictResponse {
  const file = predictionFile(run.date, run.league);
  if (!file) return run;
  ensureDir(PREDICTIONS_DIR);
  const saved: PredictResponse = { ...run, savedAt: new Date().toISOString() };
  writeFileAtomic(file, JSON.stringify(saved));
  return saved;
}

export function loadPredictionRun(date: string, league: string): PredictResponse | null {
  const file = predictionFile(date, league);
  if (!file || !fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as PredictResponse;
  } catch {
    return null;
  }
}
