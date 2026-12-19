"use client";

import { KeyRound, SlidersHorizontal, X } from "lucide-react";

export interface AppSettings {
  geminiApiKey: string;
  footballDataApiKey: string;
  model: "gemini-decision-2" | "gemini-decision-1";
  blendWeight: number;
  lookbackDays: number;
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  serverGeminiConfigured: boolean;
  serverFdConfigured: boolean;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onChange,
  serverGeminiConfigured,
  serverFdConfigured,
}: SettingsModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4">
      <div className="w-full max-w-lg border border-ink bg-paper-50">
        <div className="flex items-center justify-between border-b border-rule px-5 py-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-ink" />
            <h2 className="font-serif text-lg font-semibold text-ink">
              Engine &amp; API Configuration
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-ink-muted hover:bg-paper-200 hover:text-ink"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Gemini API Key */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink">
                <KeyRound className="h-3.5 w-3.5 text-turf" />
                Gemini API Key
              </label>
              <span
                className={`border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                  serverGeminiConfigured || settings.geminiApiKey.trim()
                    ? "border-turf/30 bg-turf-soft text-turf"
                    : "border-ochre/30 bg-ochre-soft text-ochre"
                }`}
              >
                {serverGeminiConfigured
                  ? "Loaded from .env.local"
                  : settings.geminiApiKey.trim()
                  ? "Session override active"
                  : "Poisson fallback"}
              </span>
            </div>
            <input
              type="password"
              value={settings.geminiApiKey}
              onChange={(e) =>
                onChange({ ...settings, geminiApiKey: e.target.value })
              }
              placeholder={
                serverGeminiConfigured
                  ? "Using server GEMINI_API_KEY (override optional)"
                  : "AIza... (sent via request header only)"
              }
              className="w-full border border-rule-strong bg-paper-100 px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-ink focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-subtle">
              Calls <code className="text-ink">ai.decisions.create</code> on{" "}
              <code className="text-ink">v1beta</code> in a single pass per match (zero output tokens billed).
            </p>
          </div>

          {/* Model + Lookback */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink">
                Decision Model
              </label>
              <select
                value={settings.model}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    model: e.target.value as AppSettings["model"],
                  })
                }
                className="w-full border border-rule-strong bg-paper-100 px-2.5 py-2 text-xs text-ink focus:border-ink focus:outline-none"
              >
                <option value="gemini-decision-2">gemini-decision-2 (Default)</option>
                <option value="gemini-decision-1">gemini-decision-1 (Legacy)</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink">
                History Lookback
              </label>
              <select
                value={settings.lookbackDays}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    lookbackDays: Number(e.target.value),
                  })
                }
                className="w-full border border-rule-strong bg-paper-100 px-2.5 py-2 text-xs text-ink focus:border-ink focus:outline-none"
              >
                <option value={30}>Last 30 days</option>
                <option value={45}>Last 45 days (Default)</option>
                <option value={60}>Last 60 days</option>
                <option value={90}>Last 90 days</option>
                <option value={120}>Last 120 days</option>
              </select>
            </div>
          </div>

          {/* Blend Weight */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-ink">
                Probability Blend
              </span>
              <span className="font-mono text-turf tabular-nums">
                {Math.round(settings.blendWeight * 100)}% Gemini /{" "}
                {Math.round((1 - settings.blendWeight) * 100)}% Poisson
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.blendWeight}
              onChange={(e) =>
                onChange({
                  ...settings,
                  blendWeight: Number.parseFloat(e.target.value),
                })
              }
              className="w-full accent-turf"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] uppercase text-ink-subtle">
              <span>Pure Statistical</span>
              <span>Calibrated Blend</span>
              <span>Pure Decision API</span>
            </div>
          </div>

          {/* Optional Football-Data.org Key */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-ink">
                Football-Data.org Key{" "}
                <span className="font-normal normal-case text-ink-subtle">(optional)</span>
              </label>
              <span className="font-mono text-[10px] text-ink-subtle">
                {serverFdConfigured ? "Configured" : "ESPN needs no key"}
              </span>
            </div>
            <input
              type="password"
              value={settings.footballDataApiKey}
              onChange={(e) =>
                onChange({ ...settings, footballDataApiKey: e.target.value })
              }
              placeholder="Optional backup free-tier API token"
              className="w-full border border-rule-strong bg-paper-100 px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-ink focus:outline-none"
            />
          </div>

          {/* Plain note */}
          <div className="border-l-2 border-turf bg-paper-100 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
            <strong className="text-ink">Note on training:</strong>{" "}
            Gemini Decision 2 has no weight fine-tuning endpoint. Refreshing history caches past ESPN results, fits team attack/defense ratings &amp; holdout temperature scaling, and injects labeled historical match examples into every Decision API request as in-context grounding.
          </div>
        </div>

        <div className="flex justify-end border-t border-rule bg-paper-100 px-5 py-3">
          <button
            onClick={onClose}
            className="bg-ink px-5 py-2 text-xs font-semibold uppercase tracking-wider text-paper-50 hover:bg-turf"
          >
            Save &amp; Close
          </button>
        </div>
      </div>
    </div>
  );
}
