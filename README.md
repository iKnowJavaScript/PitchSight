<p align="center">
  <img src="./docs/hero-banner.svg" alt="PitchSight — Matchday Form &amp; Probability Ledger" width="100%" />
</p>

# PitchSight — Football Probability Ledger

> **Sample Project:** A reference implementation demonstrating how to use the **Gemini Decision Model API (`gemini-decision-2`)** to estimate calibrated football betting probabilities using **real historical match data as in-context training and calibration data**.

This is **not** a betting advice tool or guaranteed predictor. It is a clean, working example of pairing a zero-key sports history API with Google's **zero-output-token Decisions API** (`ai.decisions.create`) and a classical **Dixon-Coles Poisson** statistical baseline.

---

## Preview

<p align="center">
  <img src="./docs/app-screenshot.png" alt="PitchSight Matchday Form &amp; Probability Ledger Interface" width="100%" />
</p>

## Architecture

<p align="center">
  <img src="./docs/architecture-diagram.svg" alt="PitchSight Pipeline Architecture" width="100%" />
</p>

### How "Training Data" Works with Gemini Decision 2

The Gemini Decisions API (`gemini-decision-2`) does **not** expose a weight fine-tuning endpoint. Instead, it evaluates up to 1,000 structured closed-ended questions (`noul`, `choice`, `score`) over a shared input context in a **single forward pass** with **0 output tokens** billed.

In this sample project, historical match data acts as training and calibration data in three concrete ways:

1. **Historical Priors & Team Ratings** — Queries past completed matches (30–120 day lookback) from ESPN's free public soccer API and computes empirical-Bayes league base rates plus home/away attack and defense strength multipliers per club.
2. **Walk-Forward Statistical Calibration** — Splits historical matches chronologically (65% train / 35% holdout) to measure **Brier Score**, **Log Loss**, **1X2 / BTTS / O2.5 accuracy**, and fit an optimal **temperature scaling factor `T`**.
3. **Few-Shot In-Context Grounding** — Selects the most relevant completed matches (head-to-head meetings, recent fixtures for both teams, and recent league results) and passes them alongside league priors and Dixon-Coles `xG` estimates directly into each `gemini-decision-2` call.

Without a `GEMINI_API_KEY`, the app runs cleanly in **Poisson Fallback** mode using the exact calibrated statistical baseline. Once a key is added, it blends `gemini-decision-2` probabilities with the baseline (configurable 0–100%).

---

## Do I Need to Click "Refresh History" Before "Run Slate"?

**No.** Clicking **Run Slate →** automatically checks `.data/history-cache.json`. If fewer than 10 completed matches are cached for the selected league(s), it fetches the last 45 days of history from ESPN, calibrates the baseline, and scores your slate in one step.

Use **Refresh History** manually only when you want to:
- Pull in newly finished results from recent matchdays
- Expand the lookback window (60, 90, or 120 days)
- Pre-warm the cache across multiple leagues before scoring

---

## Features

- **Zero-Key Free Data Provider** — Uses ESPN's public soccer scoreboard API (`site.api.espn.com`) with optional `FOOTBALL_DATA_API_KEY` backup via `football-data.org`.
- **84 Hardcoded Betting Options Across 14 Markets** — Evaluated simultaneously in a single `ai.decisions.create` pass per match (48 structured questions).
- **Datepicker & League Selector** — Pick any date (`<` / `>` day arrows + quick `Yest` / `Today` / `Tmrw` chips) and run for a single league, Top 6 leagues, or all 10 supported competitions.
- **Highest → Lowest Ranking** — Ranks every selection across all matches strictly from highest probability to lowest, with market filter, minimum probability cutoff, "Best pick per fixture" toggle, fair decimal odds (`1 / p`), and `Gemini − Base` spread.
- **Projected Pitch Stats** — Each fixture card shows projected possession, shots, shots on target, corners and fouls per team. These come from ESPN match stats in cached history, using team for/against rates shrunk toward the league average. Finished fixtures show the actual stats alongside, and only matches before the slate date are used, so the comparison is fair.
- **Editorial Form-Guide UI** — Flat archival paper ledger with hairline rules, serif headlines, tabular monospace numbers, and crisp expandable match cards.

### Hardcoded Betting Markets (14 Categories, 84 Options)

| Category | Options Included |
|---|---|
| **1X2** | Home Win (`1`), Draw (`X`), Away Win (`2`) |
| **Double Chance** | `1X`, `12`, `X2` |
| **Draw No Bet** | Home DNB, Away DNB |
| **BTTS** | Yes (`GG`), No (`NG`) |
| **Over / Under Goals** | `0.5`, `1.5`, `2.5`, `3.5`, `4.5` (Over & Under) |
| **Team Totals** | Home/Away Over `0.5`, `1.5`, `2.5` & Under `1.5` |
| **Asian Handicap** | Home `-1.5`, `-0.5`, `+0.5`, `+1.5`; Away `-1.5`, `+1.5` |
| **European Handicap (-1)** | Home `-1`, Tie `-1`, Away `+1` |
| **Halftime & HT/FT** | HT 1X2, 1H O0.5/O1.5, `1/1`, `X/1`, `X/X`, `X/2`, `2/2`, Highest Scoring Half |
| **Goal Bands & Odd/Even** | `0–1`, `2–3`, `4–5`, `6+` Goals; Odd / Even |
| **Clean Sheet & Win to Nil** | Home/Away Clean Sheet, Home/Away Win to Nil |
| **Combos** | `1&O2.5`, `1&GG`, `2&O2.5`, `2&GG`, `1X&O1.5`, `1X&U3.5`, `X2&U3.5` |
| **Correct Score** | `1-0`, `2-0`, `2-1`, `3-1`, `0-0`, `1-1`, `2-2`, `0-1`, `0-2`, `1-2` |
| **First Goal & Side Markets** | First Goal, Corners `O8.5/O9.5/U10.5`, Cards `O3.5/U4.5`, Penalty, Red Card |

### Supported Leagues

Premier League (`eng.1`), La Liga (`esp.1`), Bundesliga (`ger.1`), Serie A (`ita.1`), Ligue 1 (`fra.1`), Champions League (`uefa.champions`), Europa League (`uefa.europa`), Eredivisie (`ned.1`), Primeira Liga (`por.1`), MLS (`usa.1`).

---

## Quick Start

```bash
npm install
cp .env.example .env.local
# Add GEMINI_API_KEY=... in .env.local (optional: paste in the UI Settings modal)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), pick a date and competition, and click **Run Slate →**.

---

## Where Data Is Stored

| Data | Location | Survives Restart? |
|---|---|---|
| Cached historical matches | `.data/history-cache.json` | Yes |
| Trained priors & calibration | `.data/model-state.json` | Yes |
| UI preferences (model, blend, lookback) | Browser `localStorage` | Yes |
| Prediction runs (one per date + league) | `.data/predictions/<date>__<league>.json` | Yes (reloaded when you pick that date and league again) |

> **Note:** Both `.env.local` and `.data/` are listed in `.gitignore` and never committed.

---

## Disclaimer

This repository is an educational sample demonstrating the **Gemini Decision Model API** (`gemini-decision-2`) with structured probability estimation and historical conditioning. Football outcomes are inherently uncertain — do not rely on this sample for real-money wagering.
