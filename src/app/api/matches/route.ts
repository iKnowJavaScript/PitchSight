import { NextRequest, NextResponse } from "next/server";
import { ALL_LEAGUE_CODES, TOP_LEAGUE_CODES } from "@/lib/leagues";
import { fetchEspnMultiLeagueScoreboard } from "@/lib/providers/espn";
import { fetchFootballDataFixtures } from "@/lib/providers/football-data";
import type { LeagueCode, MatchFixture } from "@/lib/types";

export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date");
  const league = req.nextUrl.searchParams.get("league") ?? "all-top";
  const fdKey =
    req.headers.get("x-football-data-key")?.trim() ||
    process.env.FOOTBALL_DATA_API_KEY?.trim() ||
    "";

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json(
      { error: "Invalid date format. Use YYYY-MM-DD." },
      { status: 400 }
    );
  }

  const targetLeagues: LeagueCode[] =
    league === "all-top"
      ? TOP_LEAGUE_CODES
      : league === "all"
      ? ALL_LEAGUE_CODES
      : [league as LeagueCode];

  try {
    const { fixtures, errors } = await fetchEspnMultiLeagueScoreboard(targetLeagues, date);

    let merged: MatchFixture[] = fixtures;
    let provider: "espn" | "football-data" | "mixed" = "espn";

    // Optional Football-Data.org fallback if ESPN returned zero and key is present
    if (merged.length === 0 && fdKey) {
      const fdResults = await Promise.allSettled(
        targetLeagues.map((l) => fetchFootballDataFixtures(l, date, fdKey))
      );
      const fdFixtures: MatchFixture[] = [];
      for (const r of fdResults) {
        if (r.status === "fulfilled") fdFixtures.push(...r.value);
      }
      if (fdFixtures.length > 0) {
        merged = fdFixtures;
        provider = "football-data";
      }
    }

    return NextResponse.json({
      date,
      league,
      provider,
      count: merged.length,
      fixtures: merged,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to fetch fixtures.",
        date,
        league,
      },
      { status: 502 }
    );
  }
}
