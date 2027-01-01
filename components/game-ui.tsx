import type { ReactNode } from "react";

/* ---------------------------------------------------------------------------
 * Typography — PageHeader (clean, flat, high contrast, never button-shaped)
 * --------------------------------------------------------------------------- */
export function PageHeader({
  title,
  subtitle,
  meta,
  action,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {meta ? (
          <p className="mb-0.5 text-xs font-bold uppercase tracking-wider text-[#eef9dc]/90">
            {meta}
          </p>
        ) : null}
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle mt-1">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
    </header>
  );
}

/* ---------------------------------------------------------------------------
 * Cards — calm parchment containers with minimal border weight
 * --------------------------------------------------------------------------- */
export function GameCard({
  children,
  variant = "default",
  className = "",
}: {
  children: ReactNode;
  variant?: "default" | "featured" | "subtle";
  className?: string;
}) {
  const base =
    variant === "featured"
      ? "panel panel-featured"
      : variant === "subtle"
        ? "panel-subtle"
        : "panel";
  return <section className={`${base} ${className}`}>{children}</section>;
}

/* ---------------------------------------------------------------------------
 * Non-interactive Status Badges (flat, soft tint, NO drop shadow / gloss)
 * --------------------------------------------------------------------------- */
export type BadgeTone =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "accent";

export function StatusBadge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span className={`badge badge-${tone} ${className}`}>{children}</span>
  );
}

/* ---------------------------------------------------------------------------
 * Non-interactive Stat Chip (compact HUD metric: Coins / Streak / Best)
 * --------------------------------------------------------------------------- */
export function StatChip({
  icon,
  label,
  value,
  tone = "gold",
}: {
  icon: ReactNode;
  label: string;
  value: string | number;
  tone?: "gold" | "green" | "blue";
}) {
  const iconBg =
    tone === "green"
      ? "bg-[var(--green-soft)] text-[var(--green-text)] border-[var(--green-border)]"
      : tone === "blue"
        ? "bg-[var(--blue-soft)] text-[var(--blue-text)] border-[var(--blue-border)]"
        : "bg-[var(--gold-soft)] text-[var(--gold-text)] border-[#e4c158]";

  return (
    <div className="stat-chip">
      <span
        aria-hidden="true"
        className={`flex size-8 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] ${iconBg}`}
      >
        {icon}
      </span>
      <div className="leading-tight">
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <p className="num text-[20px] text-espresso">{value}</p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Progress Meter (recessed track, optional 21-mark streak threshold)
 * --------------------------------------------------------------------------- */
export function ProgressMeter({
  value,
  max = 100,
  tone = "green",
  threshold,
  label,
  className = "",
}: {
  value: number;
  max?: number;
  tone?: "green" | "gold" | "warning";
  threshold?: number;
  label: string;
  className?: string;
}) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  const fillClass =
    tone === "gold"
      ? "trail-fill trail-fill-gold"
      : tone === "warning"
        ? "trail-fill trail-fill-warning"
        : "trail-fill";

  return (
    <div
      className={`trail ${className}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <div className={fillClass} style={{ width: `${pct}%` }} />
      {threshold !== undefined ? (
        <div
          className="trail-mark"
          style={{ insetInlineStart: `${(threshold / max) * 100}%` }}
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Empty State (compact, focused, single action)
 * --------------------------------------------------------------------------- */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-6 text-center">
      {icon ? (
        <span
          aria-hidden="true"
          className="mb-3 flex size-12 items-center justify-center rounded-[14px] border-2 border-border bg-parchment-mid text-muted-foreground"
        >
          {icon}
        </span>
      ) : null}
      <h2 className="section-title">{title}</h2>
      <p className="mt-1 max-w-[38ch] text-sm font-medium text-muted-foreground">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

