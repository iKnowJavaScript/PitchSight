import { getLeagueInfo } from "../leagues";
import type { HistoricalMatch, LeagueCode, MatchFixture } from "../types";

const FD_BASE = "https://api.football-data.org/v4";

interface FdMatch {
  id: number;
  utcDate: string;
  status: string;
  homeTeam: { id: number; name: string; shortName?: string; tla?: string; crest?: string };
  awayTeam: { id: number; name: string; shortName?: string; tla?: string; crest?: string };
  score?: {
    fullTime?: { home: number | null; away: number | null };
    halfTime?: { home: number | null; away: number | null };
  };
}

/**
 * Optional Football-Data.org v4 provider (free tier supports 12 major competitions, requires API key).
 */
export async function fetchFootballDataFixtures(
  league: LeagueCode,
  dateStr: string,
  apiKey: string
): Promise<MatchFixture[]> {
  const info = getLeagueInfo(league);
  if (!info.footballDataCode || !apiKey) return [];

  const url = `${FD_BASE}/competitions/${info.footballDataCode}/matches?dateFrom=${dateStr}&dateTo=${dateStr}`;
  const res = await fetch(url, {
    headers: { "X-Auth-Token": apiKey },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`football-data.org HTTP ${res.status} for ${info.footballDataCode}`);
  }
  const data = (await res.json()) as { matches?: FdMatch[] };
  return (data.matches ?? []).map((m) => {
    const status: MatchFixture["status"] =
      m.status === "FINISHED"
        ? "post"
        : m.status === "IN_PLAY" || m.status === "PAUSED"
        ? "in"
        : "pre";
    const dt = new Date(m.utcDate);
    return {
      id: `fd_${m.id}`,
      league,
      leagueName: info.name,
      date: m.utcDate,
      kickoffLabel:
        dt.toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
          timeZone: "UTC",
        }) + " UTC",
      status,
      statusDetail: m.status,
      home: {
        id: `fd_${m.homeTeam.id}`,
        name: m.homeTeam.name,
        shortName: m.homeTeam.shortName ?? m.homeTeam.name,
        abbreviation: m.homeTeam.tla ?? "HOM",
        logo: m.homeTeam.crest,
      },
      away: {
        id: `fd_${m.awayTeam.id}`,
        name: m.awayTeam.name,
        shortName: m.awayTeam.shortName ?? m.awayTeam.name,
        abbreviation: m.awayTeam.tla ?? "AWY",
        logo: m.awayTeam.crest,
      },
      homeScore: m.score?.fullTime?.home ?? undefined,
      awayScore: m.score?.fullTime?.away ?? undefined,
      homeHalfScore: m.score?.halfTime?.home ?? undefined,
      awayHalfScore: m.score?.halfTime?.away ?? undefined,
      provider: "football-data",
    };
  });
}

export async function fetchFootballDataHistory(
  league: LeagueCode,
  dateFrom: string,
  dateTo: string,
  apiKey: string
): Promise<HistoricalMatch[]> {
  const info = getLeagueInfo(league);
  if (!info.footballDataCode || !apiKey) return [];

  const url = `${FD_BASE}/competitions/${info.footballDataCode}/matches?status=FINISHED&dateFrom=${dateFrom}&dateTo=${dateTo}`;
  const res = await fetch(url, {
    headers: { "X-Auth-Token": apiKey },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`football-data.org HTTP ${res.status}`);
  }
  const data = (await res.json()) as { matches?: FdMatch[] };
  const out: HistoricalMatch[] = [];
  for (const m of data.matches ?? []) {
    const hg = m.score?.fullTime?.home;
    const ag = m.score?.fullTime?.away;
    if (hg == null || ag == null) continue;
    out.push({
      id: `fd_${m.id}`,
      league,
      date: m.utcDate,
      homeId: `fd_${m.homeTeam.id}`,
      homeName: m.homeTeam.name,
      awayId: `fd_${m.awayTeam.id}`,
      awayName: m.awayTeam.name,
      homeGoals: hg,
      awayGoals: ag,
      homeHalfGoals: m.score?.halfTime?.home ?? undefined,
      awayHalfGoals: m.score?.halfTime?.away ?? undefined,
      result: hg > ag ? "H" : hg < ag ? "A" : "D",
      source: "football-data",
    });
  }
  return out;
}
