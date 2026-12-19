import fs from "fs";
import path from "path";
import type { HistoricalMatch, LeagueCode, TrainingState } from "./types";

const DATA_DIR = path.join(process.cwd(), ".data");
const HISTORY_FILE = path.join(DATA_DIR, "history-cache.json");
const MODEL_FILE = path.join(DATA_DIR, "model-state.json");

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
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
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(cache), "utf8");
}

export function mergeHistoricalMatches(
  existing: HistoricalMatch[],
  incoming: HistoricalMatch[]
): HistoricalMatch[] {
  const byId = new Map<string, HistoricalMatch>();
  for (const m of existing) byId.set(`${m.league}:${m.id}`, m);
  for (const m of incoming) byId.set(`${m.league}:${m.id}`, m);
  return Array.from(byId.values()).sort(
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
  fs.writeFileSync(MODEL_FILE, JSON.stringify(state, null, 2), "utf8");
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
