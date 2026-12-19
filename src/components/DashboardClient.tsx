"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { BETTING_OPTIONS, MARKET_CATEGORIES } from "@/lib/betting-options";
import { LEAGUES } from "@/lib/leagues";
import type { MarketCategory, PredictResponse, TrainingState } from "@/lib/types";
import { MatchCard } from "./MatchCard";
import { ProbabilityBar, probTextClass, riskBadgeClass } from "./ProbabilityBar";
import { type AppSettings, SettingsModal } from "./SettingsModal";
import { TrainingPanel } from "./TrainingPanel";

function formatLocalDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDate(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

type ActiveTab = "leaderboard" | "matches" | "markets" | "training";

const TABS: ActiveTab[] = ["leaderboard", "matches", "markets", "training"];
const VALID_LEAGUES = new Set<string>(["all-top", "all", ...LEAGUES.map((l) => l.code)]);

/** Reads tab / date / league from the query string, ignoring anything invalid. */
function readUrlState(): { tab?: ActiveTab; date?: string; league?: string } {
  const p = new URLSearchParams(window.location.search);
  const tab = p.get("tab");
  const date = p.get("date");
  const league = p.get("league");
  return {
    tab: tab && (TABS as string[]).includes(tab) ? (tab as ActiveTab) : undefined,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
    league: league && VALID_LEAGUES.has(league) ? league : undefined,
  };
}

export function DashboardClient() {
  const [date, setDate] = useState<string>(() => formatLocalDate(0));
  const [league, setLeague] = useState<string>("all-top");
  const [activeTab, setActiveTab] = useState<ActiveTab>("leaderboard");
  const [urlReady, setUrlReady] = useState(false);

  // Restore tab / date / league from the URL on load and on browser back / forward
  useEffect(() => {
    const apply = () => {
      const s = readUrlState();
      setActiveTab(s.tab ?? "leaderboard");
      setDate(s.date ?? formatLocalDate(0));
      setLeague(s.league ?? "all-top");
    };
    apply();
    setUrlReady(true);
    window.addEventListener("popstate", apply);
    return () => window.removeEventListener("popstate", apply);
  }, []);

  // Mirror state into the URL. Tab switches add a history entry (so Back works);
  // date and league changes replace the current entry to avoid flooding history.
  useEffect(() => {
    if (!urlReady) return;
    const params = new URLSearchParams({ tab: activeTab, date, league });
    const next = `${window.location.pathname}?${params.toString()}`;
    if (next === `${window.location.pathname}${window.location.search}`) return;
    const current = readUrlState();
    if (current.tab && current.tab !== activeTab) {
      window.history.pushState(null, "", next);
    } else {
      window.history.replaceState(null, "", next);
    }
  }, [urlReady, activeTab, date, league]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>({
    geminiApiKey: "",
    footballDataApiKey: "",
    model: "gemini-decision-2",
    blendWeight: 0.65,
    lookbackDays: 45,
  });

  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(false);
  const [serverFdConfigured, setServerFdConfigured] = useState(false);
  const [trainingState, setTrainingState] = useState<TrainingState | null>(null);
  const [cachedCount, setCachedCount] = useState(0);

  const [isTraining, setIsTraining] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [result, setResult] = useState<PredictResponse | null>(null);

  // Filters
  const [marketFilter, setMarketFilter] = useState<"ALL" | MarketCategory>("ALL");
  const [minProb, setMinProb] = useState<number>(0.55);
  const [bestPerMatchOnly, setBestPerMatchOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [fixtureLeague, setFixtureLeague] = useState<string>("ALL");
  const [fixtureTeam, setFixtureTeam] = useState<string>("ALL");
  const [visibleLimit, setVisibleLimit] = useState(60);

  const flashStatus = useCallback((msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((curr) => (curr === msg ? null : curr)), 5000);
  }, []);

  useEffect(() => {
    async function loadInit() {
      try {
        const [stRes, trRes] = await Promise.all([
          fetch("/api/status"),
          fetch("/api/train"),
        ]);
        if (stRes.ok) {
          const st = await stRes.json();
          setServerGeminiConfigured(Boolean(st.geminiConfigured));
          setServerFdConfigured(Boolean(st.footballDataConfigured));
          setCachedCount(Number(st.cachedMatchesCount) || 0);
        }
        if (trRes.ok) {
          const tr = await trRes.json();
          if (tr.training) setTrainingState(tr.training);
          if (typeof tr.cachedMatchesCount === "number") {
            setCachedCount(tr.cachedMatchesCount);
          }
        }
      } catch {
        // silent init
      }
    }
    loadInit();
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("pitchsight_prefs_v1");
      if (raw) {
        const p = JSON.parse(raw);
        setSettings((prev) => ({
          ...prev,
          model: p.model === "gemini-decision-1" ? "gemini-decision-1" : "gemini-decision-2",
          blendWeight: typeof p.blendWeight === "number" ? p.blendWeight : prev.blendWeight,
          lookbackDays: typeof p.lookbackDays === "number" ? p.lookbackDays : prev.lookbackDays,
        }));
      }
    } catch {
      // ignore
    }
  }, []);

  // Restore the last saved run (from .data/predictions) for the selected date + league
  useEffect(() => {
    if (!urlReady) return;
    let cancelled = false;
    setResult(null);
    fetch(`/api/predict?date=${encodeURIComponent(date)}&league=${encodeURIComponent(league)}`)
      .then((r) => (r.ok ? (r.json() as Promise<PredictResponse>) : null))
      .then((saved) => {
        if (!cancelled && saved) setResult((curr) => curr ?? saved);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [urlReady, date, league]);

  const handleSettingsChange = (next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(
        "pitchsight_prefs_v1",
        JSON.stringify({
          model: next.model,
          blendWeight: next.blendWeight,
          lookbackDays: next.lookbackDays,
        })
      );
    } catch {
      // ignore
    }
  };

  const handleTrain = async () => {
    setErrorMsg(null);
    setIsTraining(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (settings.footballDataApiKey.trim()) {
        headers["x-football-data-key"] = settings.footballDataApiKey.trim();
      }
      const res = await fetch("/api/train", {
        method: "POST",
        headers,
        body: JSON.stringify({
          league,
          lookbackDays: settings.lookbackDays,
          useFootballData: Boolean(
            settings.footballDataApiKey.trim() || serverFdConfigured
          ),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to refresh historical data.");
      }
      setTrainingState(data.training);
      setCachedCount(data.totalCached ?? data.training.totalMatches);
      flashStatus(
        `History refreshed: ${data.training.totalMatches} matches calibrated (${data.newlyFetched} fetched).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "History refresh failed.");
    } finally {
      setIsTraining(false);
    }
  };

  const handleRunPredictions = async () => {
    setErrorMsg(null);
    setIsRunning(true);
    setVisibleLimit(60);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (settings.geminiApiKey.trim()) {
        headers["x-gemini-api-key"] = settings.geminiApiKey.trim();
      }
      if (settings.footballDataApiKey.trim()) {
        headers["x-football-data-key"] = settings.footballDataApiKey.trim();
      }

      const res = await fetch("/api/predict", {
        method: "POST",
        headers,
        body: JSON.stringify({
          date,
          league,
          model: settings.model,
          blendWeight: settings.blendWeight,
          lookbackDays: settings.lookbackDays,
          autoTrain: true,
        }),
      });
      const data = (await res.json()) as PredictResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Prediction run failed.");
      }
      setResult(data);
      if (data.trainingMeta.totalHistoricalMatches > cachedCount) {
        setCachedCount(data.trainingMeta.totalHistoricalMatches);
      }
      if (!trainingState && data.trainingMeta.totalHistoricalMatches > 0) {
        fetch("/api/train")
          .then((r) => r.json())
          .then((t) => {
            if (t.training) setTrainingState(t.training);
          })
          .catch(() => {});
      }
      if (data.totalMatches > 0) {
        flashStatus(
          `Scored ${data.totalPicks} picks across ${data.totalMatches} fixtures for ${data.date}.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Prediction failed.");
    } finally {
      setIsRunning(false);
    }
  };

  const filteredRankedPicks = useMemo(() => {
    if (!result) return [];
    const q = searchQuery.trim().toLowerCase();
    const seenMatches = new Set<string>();

    return result.rankedPicks.filter((row) => {
      if (marketFilter !== "ALL" && row.pick.category !== marketFilter) {
        return false;
      }
      if (row.pick.probability < minProb) {
        return false;
      }
      if (q) {
        const hay = `${row.homeName} ${row.awayName} ${row.leagueName} ${row.pick.label} ${row.pick.market} ${row.pick.shortCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (bestPerMatchOnly) {
        if (seenMatches.has(row.fixtureId)) return false;
        seenMatches.add(row.fixtureId);
      }
      return true;
    });
  }, [result, marketFilter, minProb, bestPerMatchOnly, searchQuery]);

  // Leagues present in the current slate, with fixture counts (for the Fixtures filter)
  const slateLeagues = useMemo(() => {
    const counts = new Map<string, { code: string; name: string; count: number }>();
    for (const m of result?.matches ?? []) {
      const entry = counts.get(m.fixture.league) ?? {
        code: m.fixture.league,
        name: m.fixture.leagueName,
        count: 0,
      };
      entry.count++;
      counts.set(m.fixture.league, entry);
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [result]);

  // A filter left over from another slate falls back to "ALL"
  const activeFixtureLeague = slateLeagues.some((l) => l.code === fixtureLeague)
    ? fixtureLeague
    : "ALL";

  // Teams playing in the slate (limited to the chosen league), sorted by name
  const slateTeams = useMemo(() => {
    const names = new Set<string>();
    for (const m of result?.matches ?? []) {
      if (activeFixtureLeague !== "ALL" && m.fixture.league !== activeFixtureLeague) continue;
      names.add(m.fixture.home.name);
      names.add(m.fixture.away.name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [result, activeFixtureLeague]);

  const activeFixtureTeam = slateTeams.includes(fixtureTeam) ? fixtureTeam : "ALL";

  const filteredMatches = useMemo(() => {
    if (!result) return [];
    const q = searchQuery.trim().toLowerCase();
    return result.matches.filter((m) => {
      if (activeFixtureLeague !== "ALL" && m.fixture.league !== activeFixtureLeague) return false;
      if (
        activeFixtureTeam !== "ALL" &&
        m.fixture.home.name !== activeFixtureTeam &&
        m.fixture.away.name !== activeFixtureTeam
      ) {
        return false;
      }
      if (!q) return true;
      return `${m.fixture.home.name} ${m.fixture.away.name} ${m.fixture.leagueName}`
        .toLowerCase()
        .includes(q);
    });
  }, [result, searchQuery, activeFixtureLeague, activeFixtureTeam]);

  const hasGeminiKey = serverGeminiConfigured || Boolean(settings.geminiApiKey.trim());
  const topProbability = result?.rankedPicks[0]?.pick.probability ?? null;
  const avgTotalXg =
    result && result.matches.length > 0
      ? result.matches.reduce((s, m) => s + m.expectedTotalGoals, 0) /
        result.matches.length
      : null;

  return (
    <div className="min-h-screen pb-16">
      {/* Broadsheet Masthead */}
      <header className="border-b-2 border-ink bg-paper-50">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-subtle">
                <span className="inline-block h-1.5 w-1.5 bg-turf" />
                <span>Sample Project · Gemini Decision Model API</span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">
                  {BETTING_OPTIONS.length} Hardcoded Options
                </span>
              </div>
              <h1 className="mt-1 font-serif text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                PitchSight
                <span className="ml-2 font-normal italic text-ink-muted">
                  Form &amp; Probability Ledger
                </span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <button
                onClick={() => setActiveTab("training")}
                className="border-b border-rule-strong pb-0.5 text-ink-muted hover:border-ink hover:text-ink tabular-nums"
              >
                {cachedCount} cached matches
              </button>

              <span className="text-rule-strong">|</span>

              <button
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 border border-ink bg-paper-100 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-ink transition hover:bg-ink hover:text-paper-50"
              >
                <span
                  className={`h-1.5 w-1.5 ${
                    hasGeminiKey ? "bg-turf" : "bg-ochre"
                  }`}
                />
                <span>{hasGeminiKey ? settings.model : "Poisson Fallback"}</span>
                <SlidersHorizontal className="h-3 w-3 opacity-70" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {/* Flat Rule-Separated Matchday Control Strip */}
        <section className="border border-ink bg-paper-50">
          <div className="grid grid-cols-1 divide-y divide-rule lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* Date Control */}
            <div className="p-4 lg:col-span-4">
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="match-date"
                  className="font-mono text-[10px] font-semibold uppercase tracking-widest text-ink-subtle"
                >
                  Match Date
                </label>
                <div className="flex gap-2 font-mono text-[10px]">
                  {[
                    { label: "Yest", offset: -1 },
                    { label: "Today", offset: 0 },
                    { label: "Tmrw", offset: 1 },
                  ].map((c) => {
                    const t = formatLocalDate(c.offset);
                    return (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => setDate(t)}
                        className={`uppercase tracking-wider ${
                          date === t
                            ? "border-b border-turf font-bold text-turf"
                            : "text-ink-subtle hover:text-ink"
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-stretch border border-rule-strong bg-paper-100">
                <button
                  type="button"
                  onClick={() => setDate((d) => shiftDate(d, -1))}
                  className="border-r border-rule px-2 text-ink-muted hover:bg-paper-200 hover:text-ink"
                  aria-label="Previous day"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <input
                  id="match-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-transparent px-3 py-2 font-mono text-sm text-ink focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setDate((d) => shiftDate(d, 1))}
                  className="border-l border-rule px-2 text-ink-muted hover:bg-paper-200 hover:text-ink"
                  aria-label="Next day"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* League Control */}
            <div className="p-4 lg:col-span-4">
              <label
                htmlFor="league-select"
                className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-widest text-ink-subtle"
              >
                Competition
              </label>
              <select
                id="league-select"
                value={league}
                onChange={(e) => setLeague(e.target.value)}
                className="w-full border border-rule-strong bg-paper-100 px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
              >
                <option value="all-top">Top 6 Leagues (EPL, LaLiga, BUN, SA, L1, UCL)</option>
                <option value="all">All 10 Supported Competitions</option>
                <optgroup label="Single Competition">
                  {LEAGUES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name} ({l.country})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {/* Actions */}
            <div className="flex flex-col justify-end gap-2 p-4 sm:flex-row sm:items-end lg:col-span-4">
              <button
                onClick={handleTrain}
                disabled={isTraining || isRunning}
                title="Optional: refresh or expand cached past matches. Run Slate auto-fetches history if cache is empty."
                className="inline-flex flex-1 items-center justify-center gap-1.5 border border-ink bg-paper-50 px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink transition hover:bg-paper-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isTraining ? "animate-spin" : ""}`} />
                {isTraining ? "Updating..." : "Refresh History"}
              </button>

              <button
                onClick={handleRunPredictions}
                disabled={isRunning || isTraining}
                className="inline-flex flex-[1.2] items-center justify-center gap-2 bg-turf px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-widest text-paper-50 transition hover:bg-turf-dark disabled:opacity-50"
              >
                {isRunning && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                {isRunning ? "Scoring..." : "Run Slate →"}
              </button>
            </div>
          </div>

          {/* Honest, ultra-clear workflow line */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule bg-paper-100 px-4 py-2 text-[11px] text-ink-muted">
            <span>
              <strong className="text-ink">Tip:</strong> No need to click{" "}
              <em>Refresh History</em> first — <em>Run Slate</em> auto-loads the past {settings.lookbackDays} days from ESPN if the cache is empty.
            </span>
            <span className="font-mono text-[10px] uppercase text-ink-subtle tabular-nums">
              Blend: {Math.round(settings.blendWeight * 100)}% Gemini /{" "}
              {Math.round((1 - settings.blendWeight) * 100)}% Poisson
            </span>
          </div>
        </section>

        {/* Inline Status / Errors */}
        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 border-l-2 border-clay bg-clay-soft px-4 py-2.5 text-xs text-clay">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {statusMsg && !errorMsg && (
          <div className="mt-4 border-l-2 border-turf bg-turf-soft px-4 py-2 text-xs text-turf-dark">
            {statusMsg}
          </div>
        )}
        {result?.notice && (
          <div className="mt-3 border-l-2 border-ochre bg-ochre-soft px-4 py-2 text-xs text-ochre">
            {result.notice}
          </div>
        )}

        {/* Slim Ledger Readout Strip */}
        <section className="mt-5 grid grid-cols-2 border-y border-rule py-3 md:grid-cols-5">
          <div className="px-2 md:border-r md:border-rule">
            <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
              Fixtures
            </div>
            <div className="font-serif text-2xl text-ink tabular-nums">
              {result ? result.totalMatches : "—"}
            </div>
          </div>
          <div className="border-l border-rule px-3 md:border-r">
            <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
              Markets / Match
            </div>
            <div className="font-serif text-2xl text-ink tabular-nums">
              {BETTING_OPTIONS.length}
            </div>
          </div>
          <div className="mt-2 px-2 md:mt-0 md:border-r md:border-rule md:px-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
              Highest Signal
            </div>
            <div className="font-serif text-2xl text-turf tabular-nums">
              {topProbability !== null ? `${(topProbability * 100).toFixed(1)}%` : "—"}
            </div>
          </div>
          <div className="mt-2 border-l border-rule px-3 md:mt-0 md:border-l-0 md:border-r">
            <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
              Avg Total xG
            </div>
            <div className="font-serif text-2xl text-ink tabular-nums">
              {avgTotalXg !== null ? avgTotalXg.toFixed(2) : "—"}
            </div>
          </div>
          <div className="col-span-2 mt-2 border-t border-rule pt-2 px-2 md:col-span-1 md:mt-0 md:border-t-0 md:pt-0 md:px-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
              Active Engine
            </div>
            <div className="mt-1 truncate font-mono text-xs font-semibold text-ink">
              {result
                ? result.engine
                : hasGeminiKey
                ? settings.model
                : "poisson-fallback"}
            </div>
          </div>
        </section>

        {/* Editorial Underline Navigation */}
        <section className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-rule">
          <nav className="flex flex-wrap gap-6" aria-label="Views">
            {[
              { id: "leaderboard" as ActiveTab, label: "Ranked Picks" },
              {
                id: "matches" as ActiveTab,
                label: `Fixtures (${result?.totalMatches ?? 0})`,
              },
              {
                id: "markets" as ActiveTab,
                label: `Market Index (${BETTING_OPTIONS.length})`,
              },
              { id: "training" as ActiveTab, label: "History & Calibration" },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`-mb-px border-b-2 pb-2.5 text-sm font-medium transition ${
                    active
                      ? "border-ink font-semibold text-ink"
                      : "border-transparent text-ink-subtle hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {(activeTab === "leaderboard" || activeTab === "matches") && result && (
            <div className="relative mb-2 w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter team or market..."
                className="w-full border border-rule-strong bg-paper-50 py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-subtle focus:border-ink focus:outline-none"
              />
            </div>
          )}
        </section>

        {/* Active View */}
        <div className="mt-6">
          {activeTab === "training" ? (
            <TrainingPanel
              training={trainingState}
              isTraining={isTraining}
              onTrain={handleTrain}
            />
          ) : activeTab === "markets" ? (
            <div className="space-y-4">
              <p className="max-w-3xl text-sm leading-relaxed text-ink-muted">
                All <strong className="text-ink">{BETTING_OPTIONS.length} hardcoded betting options</strong> across{" "}
                <strong className="text-ink">{MARKET_CATEGORIES.length} market groups</strong> are evaluated simultaneously in a single forward pass per fixture via <code className="text-ink">gemini-decision-2</code>, alongside exact Dixon-Coles bivariate Poisson baselines.
              </p>
              <div className="grid grid-cols-1 gap-px border border-rule bg-rule md:grid-cols-2">
                {MARKET_CATEGORIES.map((cat) => {
                  const opts = BETTING_OPTIONS.filter((o) => o.category === cat);
                  return (
                    <div key={cat} className="bg-paper-50 p-4">
                      <div className="mb-2 flex items-baseline justify-between border-b border-rule pb-1.5">
                        <h3 className="font-serif text-base font-semibold text-ink">
                          {cat}
                        </h3>
                        <span className="font-mono text-[10px] uppercase text-ink-subtle tabular-nums">
                          {opts.length} options
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {opts.map((o) => (
                          <span
                            key={o.id}
                            title={o.description}
                            className="border border-rule bg-paper-100 px-2 py-0.5 text-xs text-ink-muted"
                          >
                            {o.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : !result ? (
            <div className="border border-rule bg-paper-50 px-6 py-16 text-center">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-subtle">
                Ready · {date}
              </p>
              <h2 className="mt-2 font-serif text-3xl font-normal text-ink">
                Choose a matchday slate and score the board.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
                PitchSight pulls live fixtures and past match history from ESPN&apos;s free soccer API, calibrates team strength and league base rates, evaluates {BETTING_OPTIONS.length} hardcoded betting markets with <code className="text-ink">gemini-decision-2</code>, and ranks every pick from highest probability to lowest.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={handleRunPredictions}
                  disabled={isRunning}
                  className="bg-turf px-6 py-2.5 font-mono text-xs font-bold uppercase tracking-widest text-paper-50 hover:bg-turf-dark"
                >
                  Run Slate for {date} →
                </button>
                <button
                  onClick={handleTrain}
                  disabled={isTraining}
                  className="border border-ink bg-paper-50 px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-ink hover:bg-paper-200"
                >
                  {isTraining ? "Updating..." : "Refresh History"}
                </button>
              </div>
            </div>
          ) : result.totalMatches === 0 ? (
            <div className="border border-rule bg-paper-50 p-12 text-center">
              <h3 className="font-serif text-2xl font-normal text-ink">
                No fixtures listed for {result.date}.
              </h3>
              <p className="mt-2 text-sm text-ink-muted">
                {result.notice || "Use the date arrows above or switch to All 10 Supported Competitions."}
              </p>
            </div>
          ) : activeTab === "matches" ? (
            <div className="space-y-4">
              {/* Fixture Filter Bar: league chips + team picker */}
              <div className="flex flex-wrap items-center justify-between gap-3 border border-rule bg-paper-50 px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by league">
                  {[{ code: "ALL", name: "All leagues", count: result.matches.length }, ...slateLeagues].map(
                    (l) => {
                      const active = activeFixtureLeague === l.code;
                      return (
                        <button
                          key={l.code}
                          onClick={() => {
                            setFixtureLeague(l.code);
                            setFixtureTeam("ALL");
                          }}
                          aria-pressed={active}
                          className={`border px-2.5 py-1 font-mono text-[11px] transition ${
                            active
                              ? "border-ink bg-ink text-paper-50"
                              : "border-rule bg-paper-100 text-ink-muted hover:border-ink hover:text-ink"
                          }`}
                        >
                          {l.name} <span className="tabular-nums opacity-70">({l.count})</span>
                        </button>
                      );
                    }
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <select
                    value={activeFixtureTeam}
                    onChange={(e) => setFixtureTeam(e.target.value)}
                    aria-label="Filter by team"
                    className="border border-rule-strong bg-paper-100 px-2.5 py-1 text-xs text-ink focus:border-ink focus:outline-none"
                  >
                    <option value="ALL">All teams ({slateTeams.length})</option>
                    {slateTeams.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                    {filteredMatches.length} of {result.matches.length}
                  </span>
                  {(activeFixtureLeague !== "ALL" || activeFixtureTeam !== "ALL" || searchQuery) && (
                    <button
                      onClick={() => {
                        setFixtureLeague("ALL");
                        setFixtureTeam("ALL");
                        setSearchQuery("");
                      }}
                      className="font-mono text-[11px] uppercase tracking-wider text-ink-muted underline-offset-2 hover:text-ink hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {filteredMatches.length === 0 && (
                <p className="border border-dashed border-rule-strong bg-paper-50 px-4 py-6 text-center text-sm text-ink-muted">
                  No fixtures match these filters.
                </p>
              )}

              {filteredMatches.map((m, idx) => (
                <MatchCard
                  key={m.fixture.id}
                  prediction={m}
                  rank={idx + 1}
                  defaultExpanded={idx === 0}
                />
              ))}
            </div>
          ) : (
            /* Editorial Ranked Picks Ledger */
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border border-rule bg-paper-50 px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={marketFilter}
                    onChange={(e) =>
                      setMarketFilter(e.target.value as "ALL" | MarketCategory)
                    }
                    className="border border-rule-strong bg-paper-100 px-2.5 py-1 text-xs text-ink focus:border-ink focus:outline-none"
                  >
                    <option value="ALL">All Markets ({MARKET_CATEGORIES.length})</option>
                    {MARKET_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center border border-rule-strong bg-paper-100 font-mono text-[11px]">
                    {[
                      { label: "All", val: 0 },
                      { label: "≥55%", val: 0.55 },
                      { label: "≥65%", val: 0.65 },
                      { label: "≥75%", val: 0.75 },
                      { label: "≥85%", val: 0.85 },
                    ].map((b) => (
                      <button
                        key={b.label}
                        onClick={() => setMinProb(b.val)}
                        className={`px-2 py-1 transition ${
                          minProb === b.val
                            ? "bg-ink font-semibold text-paper-50"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>

                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
                    <input
                      type="checkbox"
                      checked={bestPerMatchOnly}
                      onChange={(e) => setBestPerMatchOnly(e.target.checked)}
                      className="accent-turf"
                    />
                    Best pick per fixture
                  </label>
                </div>

                <div className="font-mono text-[11px] uppercase text-ink-subtle tabular-nums">
                  {Math.min(visibleLimit, filteredRankedPicks.length)} /{" "}
                  {filteredRankedPicks.length} picks
                </div>
              </div>

              {/* Crisp Ledger Table */}
              <div className="overflow-hidden border border-ink bg-paper-50">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-ink bg-paper-100 font-mono text-[10px] uppercase tracking-widest text-ink-muted">
                        <th className="px-4 py-2.5 font-semibold">No.</th>
                        <th className="px-4 py-2.5 font-semibold">Fixture</th>
                        <th className="px-4 py-2.5 font-semibold">Selection</th>
                        <th className="px-4 py-2.5 font-semibold">Probability</th>
                        <th className="hidden px-4 py-2.5 font-semibold md:table-cell">
                          Fair Odds
                        </th>
                        <th className="hidden px-4 py-2.5 font-semibold lg:table-cell">
                          Gemini / Base
                        </th>
                        <th className="px-4 py-2.5 font-semibold">Band</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule">
                      {filteredRankedPicks.slice(0, visibleLimit).map((row, idx) => {
                        const delta =
                          row.pick.geminiProb !== null
                            ? row.pick.geminiProb - row.pick.baselineProb
                            : null;
                        return (
                          <tr
                            key={`${row.fixtureId}:${row.pick.optionId}`}
                            className="transition hover:bg-paper-100/80"
                          >
                            <td className="px-4 py-3 font-serif italic text-ink-subtle tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-serif text-[15px] font-semibold leading-snug text-ink">
                                {row.homeName}{" "}
                                <span className="font-normal italic text-ink-subtle">v</span>{" "}
                                {row.awayName}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[10px] uppercase text-ink-subtle tabular-nums">
                                <span>{row.leagueName}</span>
                                <span>·</span>
                                <span>{row.kickoffLabel}</span>
                                <span>·</span>
                                <span>
                                  xG {row.expectedHomeGoals.toFixed(1)}–
                                  {row.expectedAwayGoals.toFixed(1)}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-ink">
                                {row.pick.label}
                              </div>
                              <div className="text-[11px] text-ink-subtle">
                                {row.pick.market}
                              </div>
                            </td>
                            <td className="w-44 px-4 py-3">
                              <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                                <span
                                  className={`text-sm font-bold ${probTextClass(
                                    row.pick.probability
                                  )}`}
                                >
                                  {(row.pick.probability * 100).toFixed(1)}%
                                </span>
                                <span className="text-[10px] text-ink-subtle">
                                  c {(row.pick.confidence * 100).toFixed(0)}%
                                </span>
                              </div>
                              <div className="mt-1.5">
                                <ProbabilityBar value={row.pick.probability} compact />
                              </div>
                            </td>
                            <td className="hidden px-4 py-3 font-mono font-semibold text-ink tabular-nums md:table-cell">
                              {row.pick.fairOdds.toFixed(2)}
                            </td>
                            <td className="hidden px-4 py-3 font-mono text-[11px] text-ink-muted tabular-nums lg:table-cell">
                              {row.pick.geminiProb !== null ? (
                                <>
                                  <span className="text-ink">
                                    {(row.pick.geminiProb * 100).toFixed(1)}%
                                  </span>
                                  <span className="mx-1 text-ink-subtle">/</span>
                                  <span>
                                    {(row.pick.baselineProb * 100).toFixed(1)}%
                                  </span>
                                  {delta !== null && (
                                    <span
                                      className={`ml-1.5 text-[10px] ${
                                        delta >= 0 ? "text-turf" : "text-clay"
                                      }`}
                                    >
                                      {delta >= 0 ? "+" : ""}
                                      {(delta * 100).toFixed(1)}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span>
                                  — / {(row.pick.baselineProb * 100).toFixed(1)}%
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${riskBadgeClass(
                                  row.pick.riskTier
                                )}`}
                              >
                                {row.pick.riskTier}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredRankedPicks.length === 0 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-4 py-12 text-center text-sm text-ink-muted"
                          >
                            No selections match the current filters. Lower the minimum probability cutoff or clear the search.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {filteredRankedPicks.length > visibleLimit && (
                  <div className="border-t border-rule bg-paper-100 p-3 text-center">
                    <button
                      onClick={() => setVisibleLimit((n) => n + 60)}
                      className="border border-ink bg-paper-50 px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink hover:bg-ink hover:text-paper-50"
                    >
                      Show 60 more ({filteredRankedPicks.length - visibleLimit} remaining)
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={handleSettingsChange}
        serverGeminiConfigured={serverGeminiConfigured}
        serverFdConfigured={serverFdConfigured}
      />
    </div>
  );
}
