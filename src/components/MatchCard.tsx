"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { MARKET_CATEGORIES } from "@/lib/betting-options";
import type { MarketCategory, MatchPrediction, PitchStatsProjection } from "@/lib/types";
import { ProbabilityBar, probTextClass, riskBadgeClass } from "./ProbabilityBar";

function FormStrip({ form }: { form?: string[] }) {
  if (!form || form.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold">
      {form.slice(-5).map((r, i) => (
        <span
          key={i}
          className={`flex h-4 w-4 items-center justify-center border ${
            r === "W"
              ? "border-turf/25 bg-turf-soft text-turf"
              : r === "D"
              ? "border-ochre/25 bg-ochre-soft text-ochre"
              : "border-clay/25 bg-clay-soft text-clay"
          }`}
        >
          {r}
        </span>
      ))}
    </span>
  );
}

function Crest({ name, logo }: { name: string; logo?: string }) {
  if (logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logo}
        alt={name}
        className="h-7 w-7 shrink-0 object-contain"
      />
    );
  }
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center border border-rule bg-paper-100 font-mono text-[10px] font-bold text-ink-muted">
      {initials}
    </span>
  );
}

function PitchStatsPanel({
  stats,
  homeName,
  awayName,
}: {
  stats: PitchStatsProjection | null | undefined;
  homeName: string;
  awayName: string;
}) {
  if (!stats || stats.rows.length === 0) {
    return (
      <div className="mb-4 border border-rule bg-paper-50 p-3 text-xs text-ink-subtle">
        <span className="font-mono text-[10px] uppercase tracking-wider">Pitch Stats</span>
        <span className="ml-2">
          No match-stat history cached yet. Click Refresh History, then run the slate again.
        </span>
      </div>
    );
  }
  const hasActual = stats.rows.some((r) => r.actualHome != null && r.actualAway != null);
  const fmt = (v: number, key: string) => (key === "possession" ? `${v.toFixed(0)}%` : v.toFixed(1));

  return (
    <div className="mb-4 border border-rule bg-paper-50">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule px-3 py-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
          Projected Pitch Stats{hasActual ? " · Actual" : ""}
        </span>
        <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
          Based on {stats.homeSample} / {stats.awaySample} team matches · {stats.leagueSample} league
        </span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 px-3 pt-2 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
        <span className="truncate">{homeName}</span>
        <span />
        <span className="truncate text-right">{awayName}</span>
      </div>
      <div className="space-y-2 px-3 pb-3 pt-1.5">
        {stats.rows.map((r) => {
          const total = r.home + r.away;
          const homePct = total > 0 ? (r.home / total) * 100 : 50;
          const actual = r.actualHome != null && r.actualAway != null;
          return (
            <div key={r.key} className="text-xs">
              <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-x-3 font-mono tabular-nums">
                <span className="font-semibold text-turf">
                  {fmt(r.home, r.key)}
                  {actual && (
                    <span className="ml-1.5 font-normal text-ink-subtle">({fmt(r.actualHome!, r.key)})</span>
                  )}
                </span>
                <span className="font-sans text-[11px] text-ink-muted">{r.label}</span>
                <span className="text-right text-ink">
                  {actual && (
                    <span className="mr-1.5 text-ink-subtle">({fmt(r.actualAway!, r.key)})</span>
                  )}
                  {fmt(r.away, r.key)}
                </span>
              </div>
              <div className="mt-1 flex h-[3px] bg-paper-200">
                <div className="bg-turf" style={{ width: `${homePct}%` }} />
                <div className="bg-ink-subtle" style={{ width: `${100 - homePct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      {hasActual && (
        <div className="border-t border-rule px-3 py-1.5 font-mono text-[10px] text-ink-subtle">
          Figures in brackets are the actual match stats.
        </div>
      )}
    </div>
  );
}

export function MatchCard({
  prediction,
  rank,
  defaultExpanded = false,
}: {
  prediction: MatchPrediction;
  rank: number;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [activeCategory, setActiveCategory] = useState<"ALL" | MarketCategory>("ALL");

  const { fixture, topPick, picks, homeProfile, awayProfile, h2hSummary, rubricScores } =
    prediction;

  const visiblePicks =
    activeCategory === "ALL"
      ? picks
      : picks.filter((p) => p.category === activeCategory);

  const xgTotal = Math.max(0.1, prediction.expectedHomeGoals + prediction.expectedAwayGoals);
  const homeXgPct = Math.round((prediction.expectedHomeGoals / xgTotal) * 100);

  return (
    <article className="border border-rule bg-paper-50">
      {/* Match Header */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full p-4 text-left transition hover:bg-paper-100/60 sm:px-5 sm:py-4"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="w-8 shrink-0 pt-0.5 font-serif text-lg italic text-ink-subtle tabular-nums">
              {String(rank).padStart(2, "0")}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                <span className="font-semibold text-ink-muted">
                  {fixture.leagueName}
                </span>
                <span>{fixture.kickoffLabel}</span>
                {fixture.status === "in" && (
                  <span className="border border-clay/30 bg-clay-soft px-1.5 py-0.5 font-bold text-clay">
                    Live · {fixture.statusDetail}
                  </span>
                )}
                {fixture.status === "post" && (
                  <span className="border border-rule bg-paper-200 px-1.5 py-0.5 text-ink">
                    FT {fixture.homeScore}–{fixture.awayScore}
                  </span>
                )}
                <span
                  className={`border px-1.5 py-0.5 ${
                    prediction.modelEngine === "poisson-fallback"
                      ? "border-ochre/30 bg-ochre-soft text-ochre"
                      : "border-turf/30 bg-turf-soft text-turf"
                  }`}
                >
                  {prediction.modelEngine}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Crest name={fixture.home.name} logo={fixture.home.logo} />
                  <div>
                    <div className="font-serif text-lg font-semibold leading-tight text-ink">
                      {fixture.home.name}
                    </div>
                    <div className="mt-1">
                      <FormStrip form={homeProfile?.recentForm ?? fixture.home.form} />
                    </div>
                  </div>
                </div>

                <span className="font-serif text-sm italic text-ink-subtle">vs</span>

                <div className="flex items-center gap-2">
                  <Crest name={fixture.away.name} logo={fixture.away.logo} />
                  <div>
                    <div className="font-serif text-lg font-semibold leading-tight text-ink">
                      {fixture.away.name}
                    </div>
                    <div className="mt-1">
                      <FormStrip form={awayProfile?.recentForm ?? fixture.away.form} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Minimalist xG Split */}
              <div className="flex max-w-sm items-center gap-2 pt-0.5 font-mono text-[11px] tabular-nums">
                <span className="font-semibold text-turf">
                  {prediction.expectedHomeGoals.toFixed(2)}
                </span>
                <div className="flex h-[4px] flex-1 bg-paper-200">
                  <div className="bg-turf" style={{ width: `${homeXgPct}%` }} />
                  <div className="bg-ink-subtle" style={{ width: `${100 - homeXgPct}%` }} />
                </div>
                <span className="text-ink-muted">
                  {prediction.expectedAwayGoals.toFixed(2)} xG
                </span>
              </div>
            </div>
          </div>

          {/* Right: Top Pick Lead */}
          <div className="flex items-center justify-between gap-5 border-t border-rule pt-3 lg:justify-end lg:border-t-0 lg:pt-0">
            <div className="text-left lg:text-right">
              <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                Top Market Signal
              </div>
              <div className="mt-0.5 flex items-center gap-2 lg:justify-end">
                <span
                  className={`border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${riskBadgeClass(
                    topPick.riskTier
                  )}`}
                >
                  {topPick.riskTier}
                </span>
                <span className="text-sm font-semibold text-ink">
                  {topPick.label}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-ink-subtle tabular-nums">
                {topPick.market} · Fair {topPick.fairOdds.toFixed(2)}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <div
                  className={`font-serif text-3xl font-normal leading-none tabular-nums ${probTextClass(
                    topPick.probability
                  )}`}
                >
                  {(topPick.probability * 100).toFixed(1)}%
                </div>
                <div className="mt-1 font-mono text-[10px] uppercase text-ink-subtle tabular-nums">
                  conf {(topPick.confidence * 100).toFixed(0)}%
                </div>
              </div>
              <span className="border border-rule bg-paper-100 p-1.5 text-ink-muted">
                {expanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Inline secondary picks */}
        {!expanded && (
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-rule pt-2.5 text-xs">
            {picks.slice(1, 5).map((p) => (
              <span key={p.optionId} className="inline-flex items-baseline gap-1.5">
                <span className="text-ink-muted">{p.label}</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${probTextClass(
                    p.probability
                  )}`}
                >
                  {(p.probability * 100).toFixed(1)}%
                </span>
              </span>
            ))}
          </div>
        )}
      </button>

      {/* Expanded Full Market Ledger */}
      {expanded && (
        <div className="border-t border-ink bg-paper-100/70 p-4 sm:p-5">
          {/* Context row */}
          <div className="mb-4 grid grid-cols-1 border border-rule bg-paper-50 md:grid-cols-3">
            <div className="border-b border-rule p-3 text-xs md:border-b-0 md:border-r">
              <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                Cached Strength (Atk / Def)
              </div>
              <div className="mt-1.5 space-y-1 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-sans text-ink-muted">{fixture.home.shortName}</span>
                  <span className="text-ink">
                    {homeProfile?.attackStrength.toFixed(2) ?? "1.00"}x /{" "}
                    {homeProfile?.defenseStrength.toFixed(2) ?? "1.00"}x
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-ink-muted">{fixture.away.shortName}</span>
                  <span className="text-ink">
                    {awayProfile?.attackStrength.toFixed(2) ?? "1.00"}x /{" "}
                    {awayProfile?.defenseStrength.toFixed(2) ?? "1.00"}x
                  </span>
                </div>
              </div>
            </div>

            <div className="border-b border-rule p-3 text-xs md:border-b-0 md:border-r">
              <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                Rubric Readout
              </div>
              <div className="mt-1.5 space-y-1 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-sans text-ink-muted">Competitiveness</span>
                  <span className="text-ink">
                    {rubricScores.competitiveness?.score ?? "—"}/3 ·{" "}
                    {
                      rubricScores.competitiveness?.labels[
                        Math.min(3, Math.round(rubricScores.competitiveness.score))
                      ]
                    }
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-ink-muted">Goal Tempo</span>
                  <span className="text-ink">
                    {rubricScores.goalTempo?.score ?? "—"}/3 ·{" "}
                    {
                      rubricScores.goalTempo?.labels[
                        Math.min(3, Math.round(rubricScores.goalTempo.score))
                      ]
                    }
                  </span>
                </div>
              </div>
            </div>

            <div className="p-3 text-xs">
              <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                Head-to-Head &amp; Grounding
              </div>
              <div className="mt-1.5 space-y-1 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-sans text-ink-muted">H2H Record</span>
                  <span className="text-ink">
                    {h2hSummary.played > 0
                      ? `${h2hSummary.homeWins}W-${h2hSummary.draws}D-${h2hSummary.awayWins}L`
                      : "None cached"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-ink-muted">Few-Shot Examples</span>
                  <span className="text-ink">
                    {prediction.fewShotCount}
                    {prediction.geminiTokensInput > 0
                      ? ` · ${prediction.geminiTokensInput} tok`
                      : ""}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <PitchStatsPanel
            stats={prediction.pitchStats}
            homeName={fixture.home.shortName}
            awayName={fixture.away.shortName}
          />

          {/* Market Category Filter Strip */}
          <div className="mb-3 flex flex-wrap gap-1.5">
            <button
              onClick={() => setActiveCategory("ALL")}
              className={`border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider transition ${
                activeCategory === "ALL"
                  ? "border-ink bg-ink text-paper-50"
                  : "border-rule bg-paper-50 text-ink-muted hover:border-ink hover:text-ink"
              }`}
            >
              All ({picks.length})
            </button>
            {MARKET_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`border px-2.5 py-1 font-mono text-[11px] transition ${
                  activeCategory === cat
                    ? "border-ink bg-ink text-paper-50"
                    : "border-rule bg-paper-50 text-ink-muted hover:border-ink hover:text-ink"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Ledger Grid */}
          <div className="grid grid-cols-1 gap-px border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-3">
            {visiblePicks.map((p, idx) => (
              <div key={p.optionId} className="bg-paper-50 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
                        {idx + 1}.
                      </span>
                      <span className="truncate text-xs font-semibold text-ink">
                        {p.label}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-ink-subtle">
                      {p.market}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div className={`text-sm font-bold ${probTextClass(p.probability)}`}>
                      {(p.probability * 100).toFixed(1)}%
                    </div>
                    <div className="text-[10px] text-ink-subtle">
                      @{p.fairOdds.toFixed(2)}
                    </div>
                  </div>
                </div>
                <div className="mt-2">
                  <ProbabilityBar value={p.probability} compact />
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-ink-subtle tabular-nums">
                  <span>Base {(p.baselineProb * 100).toFixed(1)}%</span>
                  <span>
                    {p.geminiProb !== null
                      ? `Gemini ${(p.geminiProb * 100).toFixed(1)}%`
                      : "Poisson"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
