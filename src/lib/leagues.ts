import type { LeagueCode, LeagueInfo } from "./types";

export const LEAGUES: LeagueInfo[] = [
  {
    code: "eng.1",
    name: "Premier League",
    shortName: "EPL",
    country: "England",
    badge: "ENG",
    footballDataCode: "PL",
    defaultHomeGoals: 1.58,
    defaultAwayGoals: 1.24,
    defaultCorners: 10.3,
    defaultCards: 4.1,
  },
  {
    code: "esp.1",
    name: "La Liga",
    shortName: "LaLiga",
    country: "Spain",
    badge: "ESP",
    footballDataCode: "PD",
    defaultHomeGoals: 1.48,
    defaultAwayGoals: 1.12,
    defaultCorners: 9.5,
    defaultCards: 4.8,
  },
  {
    code: "ger.1",
    name: "Bundesliga",
    shortName: "BUN",
    country: "Germany",
    badge: "GER",
    footballDataCode: "BL1",
    defaultHomeGoals: 1.72,
    defaultAwayGoals: 1.38,
    defaultCorners: 9.8,
    defaultCards: 3.9,
  },
  {
    code: "ita.1",
    name: "Serie A",
    shortName: "SA",
    country: "Italy",
    badge: "ITA",
    footballDataCode: "SA",
    defaultHomeGoals: 1.46,
    defaultAwayGoals: 1.16,
    defaultCorners: 9.6,
    defaultCards: 4.4,
  },
  {
    code: "fra.1",
    name: "Ligue 1",
    shortName: "L1",
    country: "France",
    badge: "FRA",
    footballDataCode: "FL1",
    defaultHomeGoals: 1.52,
    defaultAwayGoals: 1.19,
    defaultCorners: 9.4,
    defaultCards: 3.8,
  },
  {
    code: "uefa.champions",
    name: "Champions League",
    shortName: "UCL",
    country: "Europe",
    badge: "UCL",
    footballDataCode: "CL",
    defaultHomeGoals: 1.66,
    defaultAwayGoals: 1.28,
    defaultCorners: 9.9,
    defaultCards: 4.2,
  },
  {
    code: "uefa.europa",
    name: "Europa League",
    shortName: "UEL",
    country: "Europe",
    badge: "UEL",
    footballDataCode: "EL",
    defaultHomeGoals: 1.58,
    defaultAwayGoals: 1.25,
    defaultCorners: 9.7,
    defaultCards: 4.3,
  },
  {
    code: "ned.1",
    name: "Eredivisie",
    shortName: "ERE",
    country: "Netherlands",
    badge: "NED",
    footballDataCode: "DED",
    defaultHomeGoals: 1.76,
    defaultAwayGoals: 1.32,
    defaultCorners: 10.1,
    defaultCards: 3.3,
  },
  {
    code: "por.1",
    name: "Primeira Liga",
    shortName: "PPL",
    country: "Portugal",
    badge: "POR",
    footballDataCode: "PPL",
    defaultHomeGoals: 1.48,
    defaultAwayGoals: 1.13,
    defaultCorners: 9.9,
    defaultCards: 5.1,
  },
  {
    code: "usa.1",
    name: "Major League Soccer",
    shortName: "MLS",
    country: "USA",
    badge: "USA",
    defaultHomeGoals: 1.64,
    defaultAwayGoals: 1.22,
    defaultCorners: 9.8,
    defaultCards: 4.0,
  },
];

export const LEAGUE_MAP: Record<LeagueCode, LeagueInfo> = Object.fromEntries(
  LEAGUES.map((l) => [l.code, l])
) as Record<LeagueCode, LeagueInfo>;

export const TOP_LEAGUE_CODES: LeagueCode[] = [
  "eng.1",
  "esp.1",
  "ger.1",
  "ita.1",
  "fra.1",
  "uefa.champions",
];

export const ALL_LEAGUE_CODES: LeagueCode[] = LEAGUES.map((l) => l.code);

export function getLeagueInfo(code: string): LeagueInfo {
  return (
    LEAGUE_MAP[code as LeagueCode] ?? {
      code: "eng.1",
      name: code,
      shortName: code.toUpperCase(),
      country: "International",
      badge: "INT",
      defaultHomeGoals: 1.54,
      defaultAwayGoals: 1.2,
      defaultCorners: 9.8,
      defaultCards: 4.2,
    }
  );
}
