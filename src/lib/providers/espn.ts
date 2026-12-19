import { getLeagueInfo } from "../leagues";
import type { HistoricalMatch, LeagueCode, MatchFixture } from "../types";

const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";

export function toEspnDateParam(dateStr: string): string {
  return dateStr.replace(/-/g, "").slice(0, 8);
}

export function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

interface EspnCompetitor {
  homeAway?: string;
  score?: string;
  form?: string;
  team?: {
    id?: string;
    name?: string;
    shortDisplayName?: string;
    displayName?: string;
    abbreviation?: string;
    logo?: string;
  };
  linescores?: Array<{ value?: number }>;
  statistics?: Array<{ name?: string; displayValue?: string }>;
}

interface EspnEvent {
  id?: string;
  date?: string;
  name?: string;
  competitions?: Array<{
    date?: string;
    venue?: { fullName?: string };
    status?: {
      type?: {
        state?: string;
        completed?: boolean;
        shortDetail?: string;
        description?: string;
      };
    };
    competitors?: EspnCompetitor[];
  }>;
}

interface EspnScoreboardResponse {
  events?: EspnEvent[];
}

function parseForm(formStr?: string): string[] | undefined {
  if (!formStr) return undefined;
  const chars = formStr
    .toUpperCase()
    .split("")
    .filter((c) => c === "W" || c === "D" || c === "L");
  return chars.length ? chars : undefined;
}

function parseKickoffLabel(isoDate: string): string {
  try {
    const dt = new Date(isoDate);
    if (Number.isNaN(dt.getTime())) return "TBD";
    return dt.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "UTC",
    }) + " UTC";
  } catch {
    return "TBD";
  }
}

function extractStat(
  stats: EspnCompetitor["statistics"],
  names: string[]
): number | undefined {
  if (!stats) return undefined;
  for (const name of names) {
    const hit = stats.find((s) => s.name?.toLowerCase() === name.toLowerCase());
    if (hit?.displayValue != null) {
      const n = Number.parseFloat(hit.displayValue);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}

async function fetchJson<T>(url: string, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "PitchSight-Football-Predictor/1.0",
      },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`ESPN HTTP ${res.status} for ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch fixtures/scoreboard for a single league on a specific date (YYYY-MM-DD).
 */
export async function fetchEspnScoreboard(
  league: LeagueCode,
  dateStr: string
): Promise<MatchFixture[]> {
  const d = toEspnDateParam(dateStr);
  const url = `${ESPN_BASE}/${league}/scoreboard?dates=${d}`;
  const data = await fetchJson<EspnScoreboardResponse>(url);
  const leagueInfo = getLeagueInfo(league);
  const fixtures: MatchFixture[] = [];

  for (const ev of data.events ?? []) {
    const comp = ev.competitions?.[0];
    if (!comp || !ev.id) continue;
    const home = comp.competitors?.find((c) => c.homeAway === "home");
    const away = comp.competitors?.find((c) => c.homeAway === "away");
    if (!home?.team || !away?.team) continue;

    const rawState = comp.status?.type?.state ?? "pre";
    const status: MatchFixture["status"] =
      rawState === "post" || comp.status?.type?.completed
        ? "post"
        : rawState === "in"
        ? "in"
        : "pre";

    const isoDate = comp.date ?? ev.date ?? `${dateStr}T15:00:00Z`;
    const homeScoreNum =
      home.score != null && home.score !== "" ? Number.parseInt(home.score, 10) : undefined;
    const awayScoreNum =
      away.score != null && away.score !== "" ? Number.parseInt(away.score, 10) : undefined;

    fixtures.push({
      id: ev.id,
      league,
      leagueName: leagueInfo.name,
      date: isoDate,
      kickoffLabel: parseKickoffLabel(isoDate),
      status,
      statusDetail:
        comp.status?.type?.shortDetail ??
        comp.status?.type?.description ??
        (status === "post" ? "FT" : status === "in" ? "LIVE" : "Scheduled"),
      venue: comp.venue?.fullName,
      home: {
        id: home.team.id ?? home.team.displayName ?? "home",
        name: home.team.displayName ?? home.team.name ?? "Home",
        shortName: home.team.shortDisplayName ?? home.team.displayName ?? "Home",
        abbreviation: home.team.abbreviation ?? "HOM",
        logo: home.team.logo,
        form: parseForm(home.form),
      },
      away: {
        id: away.team.id ?? away.team.displayName ?? "away",
        name: away.team.displayName ?? away.team.name ?? "Away",
        shortName: away.team.shortDisplayName ?? away.team.displayName ?? "Away",
        abbreviation: away.team.abbreviation ?? "AWY",
        logo: away.team.logo,
        form: parseForm(away.form),
      },
      homeScore: Number.isFinite(homeScoreNum) ? homeScoreNum : undefined,
      awayScore: Number.isFinite(awayScoreNum) ? awayScoreNum : undefined,
      homeHalfScore: home.linescores?.[0]?.value,
      awayHalfScore: away.linescores?.[0]?.value,
      provider: "espn",
    });
  }

  return fixtures;
}

/**
 * Fetch completed historical matches for a league over a date range using ESPN's range syntax.
 * ESPN accepts `?dates=YYYYMMDD-YYYYMMDD` (up to ~60 days cleanly per call).
 */
export async function fetchEspnHistoryRange(
  league: LeagueCode,
  startDate: Date,
  endDate: Date
): Promise<HistoricalMatch[]> {
  const startStr = toEspnDateParam(formatDateISO(startDate));
  const endStr = toEspnDateParam(formatDateISO(endDate));
  const url = `${ESPN_BASE}/${league}/scoreboard?dates=${startStr}-${endStr}&limit=200`;
  const data = await fetchJson<EspnScoreboardResponse>(url, 14000);
  const results: HistoricalMatch[] = [];

  for (const ev of data.events ?? []) {
    const comp = ev.competitions?.[0];
    if (!comp || !ev.id) continue;
    const isCompleted =
      comp.status?.type?.completed === true || comp.status?.type?.state === "post";
    if (!isCompleted) continue;

    const home = comp.competitors?.find((c) => c.homeAway === "home");
    const away = comp.competitors?.find((c) => c.homeAway === "away");
    if (!home?.team || !away?.team) continue;

    const hg = Number.parseInt(home.score ?? "", 10);
    const ag = Number.parseInt(away.score ?? "", 10);
    if (!Number.isFinite(hg) || !Number.isFinite(ag)) continue;

    const result: "H" | "D" | "A" = hg > ag ? "H" : hg < ag ? "A" : "D";
    const homeCorners = extractStat(home.statistics, ["wonCorners", "corners"]);
    const awayCorners = extractStat(away.statistics, ["wonCorners", "corners"]);
    const homeYellow = extractStat(home.statistics, ["yellowCards"]);
    const awayYellow = extractStat(away.statistics, ["yellowCards"]);
    const homeRed = extractStat(home.statistics, ["redCards"]) ?? 0;
    const awayRed = extractStat(away.statistics, ["redCards"]) ?? 0;

    results.push({
      id: ev.id,
      league,
      date: comp.date ?? ev.date ?? endDate.toISOString(),
      homeId: home.team.id ?? home.team.displayName ?? "home",
      homeName: home.team.displayName ?? home.team.name ?? "Home",
      awayId: away.team.id ?? away.team.displayName ?? "away",
      awayName: away.team.displayName ?? away.team.name ?? "Away",
      homeGoals: hg,
      awayGoals: ag,
      homeHalfGoals: home.linescores?.[0]?.value,
      awayHalfGoals: away.linescores?.[0]?.value,
      homeCorners,
      awayCorners,
      homeCards: homeYellow != null ? homeYellow + homeRed : undefined,
      awayCards: awayYellow != null ? awayYellow + awayRed : undefined,
      result,
      source: "espn",
    });
  }

  return results;
}

/**
 * Fetch a team's recent schedule (past completed matches across competitions) for rich form & H2H.
 */
export async function fetchEspnTeamHistory(
  league: LeagueCode,
  teamId: string
): Promise<HistoricalMatch[]> {
  try {
    const url = `${ESPN_BASE}/${league}/teams/${teamId}/schedule`;
    const data = await fetchJson<EspnScoreboardResponse>(url, 8000);
    const out: HistoricalMatch[] = [];

    for (const ev of data.events ?? []) {
      const comp = ev.competitions?.[0];
      if (!comp || !ev.id) continue;
      if (comp.status?.type?.state !== "post" && !comp.status?.type?.completed) continue;
      const home = comp.competitors?.find((c) => c.homeAway === "home");
      const away = comp.competitors?.find((c) => c.homeAway === "away");
      if (!home?.team || !away?.team) continue;

      const hg =
        typeof home.score === "object" && home.score !== null
          ? Number((home.score as { value?: number }).value)
          : Number.parseInt(String(home.score ?? ""), 10);
      const ag =
        typeof away.score === "object" && away.score !== null
          ? Number((away.score as { value?: number }).value)
          : Number.parseInt(String(away.score ?? ""), 10);

      if (!Number.isFinite(hg) || !Number.isFinite(ag)) continue;

      out.push({
        id: ev.id,
        league,
        date: comp.date ?? ev.date ?? new Date().toISOString(),
        homeId: home.team.id ?? home.team.displayName ?? "home",
        homeName: home.team.displayName ?? home.team.name ?? "Home",
        awayId: away.team.id ?? away.team.displayName ?? "away",
        awayName: away.team.displayName ?? away.team.name ?? "Away",
        homeGoals: hg,
        awayGoals: ag,
        result: hg > ag ? "H" : hg < ag ? "A" : "D",
        source: "espn",
      });
    }

    return out;
  } catch {
    return [];
  }
}

/**
 * Fetch fixtures across multiple leagues in parallel for a given date.
 */
export async function fetchEspnMultiLeagueScoreboard(
  leagues: LeagueCode[],
  dateStr: string
): Promise<{ fixtures: MatchFixture[]; errors: string[] }> {
  const settled = await Promise.allSettled(
    leagues.map((l) => fetchEspnScoreboard(l, dateStr))
  );
  const fixtures: MatchFixture[] = [];
  const errors: string[] = [];

  settled.forEach((res, idx) => {
    if (res.status === "fulfilled") {
      fixtures.push(...res.value);
    } else {
      errors.push(`${leagues[idx]}: ${res.reason instanceof Error ? res.reason.message : "Failed"}`);
    }
  });

  fixtures.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  return { fixtures, errors };
}

/**
 * Fetch bulk recent history across chunks of 28 days to avoid ESPN query limits.
 */
export async function fetchEspnHistoryLookback(
  leagues: LeagueCode[],
  lookbackDays: number
): Promise<{ matches: HistoricalMatch[]; errors: string[] }> {
  const clampedDays = Math.max(7, Math.min(lookbackDays, 180));
  const chunkSize = 28;
  const now = new Date();
  const tasks: Array<{ league: LeagueCode; start: Date; end: Date }> = [];

  for (const league of leagues) {
    let cursorEnd = new Date(now.getTime() - 1000 * 60 * 60 * 24);
    let remaining = clampedDays;
    while (remaining > 0) {
      const span = Math.min(chunkSize, remaining);
      const cursorStart = new Date(cursorEnd.getTime() - (span - 1) * 86400_000);
      tasks.push({ league, start: cursorStart, end: cursorEnd });
      cursorEnd = new Date(cursorStart.getTime() - 86400_000);
      remaining -= span;
    }
  }

  // Run in gentle batches of 6 concurrent requests
  const matches: HistoricalMatch[] = [];
  const errors: string[] = [];
  for (let i = 0; i < tasks.length; i += 6) {
    const batch = tasks.slice(i, i + 6);
    const settled = await Promise.allSettled(
      batch.map((t) => fetchEspnHistoryRange(t.league, t.start, t.end))
    );
    settled.forEach((res, idx) => {
      if (res.status === "fulfilled") {
        matches.push(...res.value);
      } else {
        const t = batch[idx];
        errors.push(
          `${t.league} (${formatDateISO(t.start)}..${formatDateISO(t.end)}): ${
            res.reason instanceof Error ? res.reason.message : "fetch error"
          }`
        );
      }
    });
  }

  // Dedupe
  const seen = new Set<string>();
  const deduped: HistoricalMatch[] = [];
  for (const m of matches) {
    const key = `${m.league}:${m.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(m);
    }
  }

  return { matches: deduped, errors };
}
