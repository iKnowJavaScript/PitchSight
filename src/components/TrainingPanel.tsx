"use client";

import { RefreshCw } from "lucide-react";
import { getLeagueInfo } from "@/lib/leagues";
import type { TrainingState } from "@/lib/types";

export function TrainingPanel({
  training,
  isTraining,
  onTrain,
}: {
  training: TrainingState | null;
  isTraining: boolean;
  onTrain: () => void;
}) {
  if (!training) {
    return (
      <div className="border border-rule bg-paper-50 px-6 py-12 text-center">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ink-subtle">
          Calibration Store Empty
        </p>
        <h3 className="mt-2 font-serif text-2xl font-normal text-ink">
          No Historical Matches Cached Yet
        </h3>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
          Clicking <strong>Run Slate</strong> will automatically query the last 45 days of completed matches if your cache is empty. You can also pull a wider window right now.
        </p>
        <button
          onClick={onTrain}
          disabled={isTraining}
          className="mt-6 inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-paper-50 hover:bg-turf disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isTraining ? "animate-spin" : ""}`} />
          {isTraining ? "Querying ESPN..." : "Fetch History & Calibrate"}
        </button>
      </div>
    );
  }

  const priorsList = Object.values(training.leaguePriors).filter(
    (p) => p.matchesCount > 0
  );

  return (
    <div className="space-y-6">
      {/* Flat Editorial Ledger Summary */}
      <div className="grid grid-cols-2 border border-rule bg-paper-50 md:grid-cols-5">
        <div className="border-b border-r border-rule p-4 md:border-b-0">
          <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            Cached Matches
          </div>
          <div className="mt-1 font-serif text-3xl font-normal text-ink tabular-nums">
            {training.totalMatches}
          </div>
          <div className="mt-1 font-mono text-[10px] text-ink-subtle">
            {training.dateRange.from} → {training.dateRange.to}
          </div>
        </div>

        <div className="border-b border-rule p-4 md:border-b-0 md:border-r">
          <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            1X2 Accuracy
          </div>
          <div className="mt-1 font-serif text-3xl font-normal text-turf tabular-nums">
            {(training.calibration.accuracy1X2 * 100).toFixed(1)}%
          </div>
          <div className="mt-1 font-mono text-[10px] text-ink-subtle">
            Holdout n={training.calibration.sampleSize}
          </div>
        </div>

        <div className="border-b border-r border-rule p-4 md:border-b-0">
          <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            Brier / Log Loss
          </div>
          <div className="mt-1 font-serif text-3xl font-normal text-ink tabular-nums">
            {training.calibration.brierScore1X2.toFixed(3)}
          </div>
          <div className="mt-1 font-mono text-[10px] text-ink-subtle">
            LogLoss {training.calibration.logLoss1X2.toFixed(3)}
          </div>
        </div>

        <div className="border-b border-rule p-4 md:border-b-0 md:border-r">
          <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            O2.5 / BTTS Acc
          </div>
          <div className="mt-1 font-serif text-3xl font-normal text-ink tabular-nums">
            {(training.calibration.accuracyO25 * 100).toFixed(0)}%{" "}
            <span className="text-xl text-ink-subtle">/</span>{" "}
            {(training.calibration.accuracyBTTS * 100).toFixed(0)}%
          </div>
          <div className="mt-1 font-mono text-[10px] text-ink-subtle">
            Chronological split
          </div>
        </div>

        <div className="col-span-2 p-4 md:col-span-1">
          <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            Temp Scale (T)
          </div>
          <div className="mt-1 font-serif text-3xl font-normal text-ink tabular-nums">
            {training.calibration.temperatureScale.toFixed(2)}
          </div>
          <div className="mt-1 font-mono text-[10px] text-ink-subtle">
            {Object.keys(training.teamProfiles).length} clubs rated
          </div>
        </div>
      </div>

      {/* League Base Rates Table */}
      {priorsList.length > 0 && (
        <div className="border border-rule bg-paper-50">
          <div className="flex items-center justify-between border-b border-rule px-5 py-3.5">
            <div>
              <h3 className="font-serif text-base font-semibold text-ink">
                League Base Rates
              </h3>
              <p className="text-xs text-ink-subtle">
                Empirical priors computed from cached historical results and smoothed toward league defaults.
              </p>
            </div>
            <button
              onClick={onTrain}
              disabled={isTraining}
              className="inline-flex items-center gap-1.5 border border-ink px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-ink hover:bg-ink hover:text-paper-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isTraining ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-rule bg-paper-100 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                  <th className="px-5 py-2.5 font-medium">Competition</th>
                  <th className="px-4 py-2.5 font-medium">Sample</th>
                  <th className="px-4 py-2.5 font-medium">Home / Draw / Away</th>
                  <th className="px-4 py-2.5 font-medium">Goals / Match</th>
                  <th className="px-4 py-2.5 font-medium">BTTS</th>
                  <th className="px-5 py-2.5 font-medium">O1.5 / O2.5 / O3.5</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule font-mono tabular-nums">
                {priorsList.map((p) => {
                  const info = getLeagueInfo(p.league);
                  return (
                    <tr key={p.league} className="hover:bg-paper-100/70">
                      <td className="px-5 py-3 font-sans text-sm font-medium text-ink">
                        {info.name}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">{p.matchesCount}</td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-turf">
                          {(p.homeWinRate * 100).toFixed(0)}%
                        </span>
                        <span className="mx-1 text-ink-subtle">/</span>
                        <span className="text-ochre">
                          {(p.drawRate * 100).toFixed(0)}%
                        </span>
                        <span className="mx-1 text-ink-subtle">/</span>
                        <span className="text-ink">
                          {(p.awayWinRate * 100).toFixed(0)}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-ink">
                        {p.avgTotalGoals.toFixed(2)}{" "}
                        <span className="text-ink-subtle">
                          ({p.avgHomeGoals.toFixed(2)}–{p.avgAwayGoals.toFixed(2)})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-ink">
                        {(p.bttsRate * 100).toFixed(0)}%
                      </td>
                      <td className="px-5 py-3 text-ink-muted">
                        {(p.over15Rate * 100).toFixed(0)}% /{" "}
                        {(p.over25Rate * 100).toFixed(0)}% /{" "}
                        {(p.over35Rate * 100).toFixed(0)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Historical Sample Results */}
      <div className="border border-rule bg-paper-50">
        <div className="border-b border-rule px-5 py-3.5">
          <h3 className="font-serif text-base font-semibold text-ink">
            Recent Training Sample (Latest {Math.min(30, training.recentSample.length)})
          </h3>
          <p className="text-xs text-ink-subtle">
            Stored in <code className="text-ink">.data/history-cache.json</code> and sampled as few-shot exemplars for each matchup.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-rule bg-paper-100 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                <th className="px-5 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium">League</th>
                <th className="px-4 py-2.5 font-medium">Fixture</th>
                <th className="px-4 py-2.5 font-medium">FT</th>
                <th className="px-5 py-2.5 font-medium">Outcomes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {training.recentSample.slice(0, 30).map((m) => {
                const tot = m.homeGoals + m.awayGoals;
                const btts = m.homeGoals > 0 && m.awayGoals > 0;
                return (
                  <tr key={`${m.league}:${m.id}`} className="hover:bg-paper-100/70">
                    <td className="px-5 py-2.5 font-mono text-ink-subtle tabular-nums">
                      {m.date.slice(0, 10)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] uppercase text-ink-muted">
                      {getLeagueInfo(m.league).shortName}
                    </td>
                    <td className="px-4 py-2.5 text-sm text-ink">
                      {m.homeName}{" "}
                      <span className="font-serif italic text-ink-subtle">v</span>{" "}
                      {m.awayName}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-bold text-ink tabular-nums">
                      {m.homeGoals}–{m.awayGoals}
                    </td>
                    <td className="px-5 py-2.5">
                      <div className="flex flex-wrap gap-1.5 font-mono text-[10px] uppercase">
                        <span className="border border-rule bg-paper-100 px-1.5 py-0.5 text-ink">
                          {m.result === "H" ? "1" : m.result === "A" ? "2" : "X"}
                        </span>
                        {btts && (
                          <span className="border border-turf/25 bg-turf-soft px-1.5 py-0.5 text-turf">
                            BTTS
                          </span>
                        )}
                        <span className="border border-rule bg-paper-100 px-1.5 py-0.5 text-ink-muted">
                          {tot >= 3 ? "O2.5" : "U2.5"}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
