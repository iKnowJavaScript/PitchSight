"use client";

export function probColorClass(p: number): string {
  if (p >= 0.8) return "bg-turf";
  if (p >= 0.68) return "bg-turf-mid";
  if (p >= 0.56) return "bg-ochre";
  if (p >= 0.4) return "bg-ink-muted";
  return "bg-clay";
}

export function probTextClass(p: number): string {
  if (p >= 0.8) return "text-turf";
  if (p >= 0.68) return "text-turf-mid";
  if (p >= 0.56) return "text-ochre";
  if (p >= 0.4) return "text-ink-muted";
  return "text-clay";
}

export function riskBadgeClass(tier: string): string {
  switch (tier) {
    case "Lock":
      return "bg-turf-soft text-turf border-turf/30";
    case "Strong":
      return "bg-turf-soft/70 text-turf-dark border-turf/20";
    case "Value":
      return "bg-ochre-soft text-ochre border-ochre/30";
    case "Moderate":
      return "bg-paper-200 text-ink-muted border-rule";
    default:
      return "bg-clay-soft text-clay border-clay/25";
  }
}

export function ProbabilityBar({
  value,
  compact = false,
}: {
  value: number;
  compact?: boolean;
}) {
  const pct = Math.max(1, Math.min(100, Math.round(value * 1000) / 10));
  return (
    <div
      className={`relative w-full overflow-hidden bg-paper-200 ${
        compact ? "h-[3px]" : "h-[5px]"
      }`}
    >
      <div
        className={`h-full transition-all duration-300 ${probColorClass(value)}`}
        style={{ width: `${pct}%` }}
      />
      {/* Subtle 50% benchmark tick */}
      <span
        className="pointer-events-none absolute top-0 h-full w-px bg-paper-50/80"
        style={{ left: "50%" }}
      />
    </div>
  );
}
