import type {
  HistoricalMatch,
  LeagueCode,
  MatchFixture,
  PitchStatKey,
  PitchStatRow,
  PitchStatsProjection,
  TeamStatLine,
} from "./types";

/**
 * Projected team match stats (possession, shots, shots on target, corners, fouls).
 *
 * Uses the same multiplicative attack/defence idea as the goals model:
 *   home stat = league home average x (home team "for" rate / league avg) x (away team "against" rate / league avg)
 * Team rates are shrunk toward the league average with SHRINK_K pseudo-matches, so a team
 * with little stat history lands near the league norm instead of swinging on one game.
 */

const SHRINK_K = 4;

const COUNT_STATS: Array<{ key: Exclude<PitchStatKey, "possession">; label: string }> = [
  { key: "shots", label: "Shots" },
  { key: "shotsOnTarget", label: "Shots on target" },
  { key: "corners", label: "Corners" },
  { key: "fouls", label: "Fouls" },
];

interface Tally {
  sum: number;
  n: number;
}

interface TeamAccum {
  matches: number;
  forStat: Partial<Record<PitchStatKey, Tally>>;
  againstStat: Partial<Record<PitchStatKey, Tally>>;
}

interface LeagueAccum {
  matches: number;
  homeStat: Partial<Record<PitchStatKey, Tally>>;
  awayStat: Partial<Record<PitchStatKey, Tally>>;
}

export interface PitchStatsIndex {
  leagues: Map<string, LeagueAccum>;
  teams: Map<string, TeamAccum>; // keys: `${league}:id:${teamId}` and `${league}:name:${lowercased name}`
  overall: LeagueAccum;
}

const ALL_KEYS: PitchStatKey[] = ["possession", "shots", "shotsOnTarget", "corners", "fouls"];

function add(rec: Partial<Record<PitchStatKey, Tally>>, key: PitchStatKey, v: number | undefined) {
  if (v == null || !Number.isFinite(v)) return;
  const t = rec[key] ?? (rec[key] = { sum: 0, n: 0 });
  t.sum += v;
  t.n += 1;
}

function mean(t: Tally | undefined): number | null {
  return t && t.n > 0 ? t.sum / t.n : null;
}

function emptyLeague(): LeagueAccum {
  return { matches: 0, homeStat: {}, awayStat: {} };
}

function teamAccum(index: PitchStatsIndex, league: LeagueCode, id: string, name: string): TeamAccum {
  const idKey = `${league}:id:${id}`;
  const nameKey = `${league}:name:${name.toLowerCase()}`;
  let acc = index.teams.get(idKey) ?? index.teams.get(nameKey);
  if (!acc) acc = { matches: 0, forStat: {}, againstStat: {} };
  index.teams.set(idKey, acc);
  index.teams.set(nameKey, acc);
  return acc;
}

function hasStats(s?: TeamStatLine): s is TeamStatLine {
  return !!s && ALL_KEYS.some((k) => s[k] != null);
}

export function buildPitchStatsIndex(matches: HistoricalMatch[]): PitchStatsIndex {
  const index: PitchStatsIndex = { leagues: new Map(), teams: new Map(), overall: emptyLeague() };

  for (const m of matches) {
    if (!hasStats(m.homeStats) || !hasStats(m.awayStats)) continue;
    const league = index.leagues.get(m.league) ?? emptyLeague();
    index.leagues.set(m.league, league);
    const home = teamAccum(index, m.league, m.homeId, m.homeName);
    const away = teamAccum(index, m.league, m.awayId, m.awayName);

    league.matches++;
    index.overall.matches++;
    home.matches++;
    away.matches++;

    for (const key of ALL_KEYS) {
      const h = m.homeStats[key];
      const a = m.awayStats[key];
      add(league.homeStat, key, h);
      add(league.awayStat, key, a);
      add(index.overall.homeStat, key, h);
      add(index.overall.awayStat, key, a);
      add(home.forStat, key, h);
      add(home.againstStat, key, a);
      add(away.forStat, key, a);
      add(away.againstStat, key, h);
    }
  }

  return index;
}

function shrunk(t: Tally | undefined, prior: number): number {
  return ((t?.sum ?? 0) + SHRINK_K * prior) / ((t?.n ?? 0) + SHRINK_K);
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export function projectPitchStats(
  index: PitchStatsIndex,
  fixture: MatchFixture
): PitchStatsProjection | null {
  const leagueAcc = index.leagues.get(fixture.league);
  // Fall back to all leagues combined when this league has too little stat history
  const base = leagueAcc && leagueAcc.matches >= 10 ? leagueAcc : index.overall;
  if (base.matches === 0) return null;

  const find = (id: string, name: string) =>
    index.teams.get(`${fixture.league}:id:${id}`) ??
    index.teams.get(`${fixture.league}:name:${name.toLowerCase()}`);
  const home = find(fixture.home.id, fixture.home.name);
  const away = find(fixture.away.id, fixture.away.name);

  const rows: PitchStatRow[] = [];

  // Possession: blend each side's typical share, then add the league's home edge
  const leagueHomePoss = mean(base.homeStat.possession);
  if (leagueHomePoss != null) {
    const homePoss = shrunk(home?.forStat.possession, 50);
    const awayPoss = shrunk(away?.forStat.possession, 50);
    const homeShare = Math.max(
      25,
      Math.min(75, (homePoss + (100 - awayPoss)) / 2 + (leagueHomePoss - 50))
    );
    rows.push({
      key: "possession",
      label: "Possession %",
      home: round1(homeShare),
      away: round1(100 - homeShare),
    });
  }

  for (const { key, label } of COUNT_STATS) {
    const lh = mean(base.homeStat[key]);
    const la = mean(base.awayStat[key]);
    if (lh == null || la == null) continue;
    const avg = (lh + la) / 2;
    if (avg <= 0) continue;
    const homeFor = shrunk(home?.forStat[key], avg) / avg;
    const homeAgainst = shrunk(home?.againstStat[key], avg) / avg;
    const awayFor = shrunk(away?.forStat[key], avg) / avg;
    const awayAgainst = shrunk(away?.againstStat[key], avg) / avg;
    rows.push({ key, label, home: lh * homeFor * awayAgainst, away: la * awayFor * homeAgainst });
  }

  // Shots on target can never exceed shots
  const shots = rows.find((r) => r.key === "shots");
  const sot = rows.find((r) => r.key === "shotsOnTarget");
  if (shots && sot) {
    sot.home = Math.min(sot.home, shots.home);
    sot.away = Math.min(sot.away, shots.away);
  }
  for (const r of rows) {
    r.home = round1(r.home);
    r.away = round1(r.away);
    if (fixture.status !== "pre") {
      r.actualHome = fixture.homeStats?.[r.key];
      r.actualAway = fixture.awayStats?.[r.key];
    }
  }

  return {
    rows,
    homeSample: home?.matches ?? 0,
    awaySample: away?.matches ?? 0,
    leagueSample: base.matches,
  };
}
