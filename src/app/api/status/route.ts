import { NextResponse } from "next/server";
import { BETTING_OPTIONS, MARKET_CATEGORIES } from "@/lib/betting-options";
import { loadHistoryCache, loadTrainingState } from "@/lib/storage";

export async function GET() {
  const state = loadTrainingState();
  const cache = loadHistoryCache();

  return NextResponse.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    footballDataConfigured: Boolean(process.env.FOOTBALL_DATA_API_KEY?.trim()),
    totalBettingOptions: BETTING_OPTIONS.length,
    totalMarkets: MARKET_CATEGORIES.length,
    cachedMatchesCount: cache.matches.length,
    cacheUpdatedAt: cache.updatedAt || null,
    training: state
      ? {
          id: state.id,
          trainedAt: state.trainedAt,
          lookbackDays: state.lookbackDays,
          leagues: state.leagues,
          totalMatches: state.totalMatches,
          dateRange: state.dateRange,
          calibration: state.calibration,
          teamsTracked: Object.keys(state.teamProfiles).length,
        }
      : null,
  });
}
