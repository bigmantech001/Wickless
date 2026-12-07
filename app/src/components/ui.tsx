"use client";

import React from "react";
import { clsx } from "clsx";

export const cx = clsx;

// ---------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------

/** A candle whose lower wick is cut and caught by an amber band: the product in one glyph. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cx("h-6 w-6", className)}>
      <rect x="0.5" y="0.5" width="23" height="23" fill="none" stroke="var(--color-band-dim)" />
      <rect x="11.25" y="3" width="1.5" height="4" fill="var(--color-fg)" />
      <rect x="7.5" y="7" width="9" height="9" fill="var(--color-fg)" />
      <rect x="4" y="18" width="16" height="2" fill="var(--color-band)" />
    </svg>
  );
}

export function Wordmark({ className, compactOnMobile, sub }: { className?: string; compactOnMobile?: boolean; sub?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className={cx("leading-none", compactOnMobile && "hidden sm:block")}>
        <span className="block text-[16px] font-extrabold tracking-tight text-fg">Wickless</span>
        {sub && <span className="mt-1 block font-mono text-[9.5px] uppercase tracking-[0.16em] text-band/80">{sub}</span>}
      </span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

type ButtonVariant = "primary" | "secondary" | "ghost" | "long" | "short";

const BUTTON: Record<ButtonVariant, string> = {
  primary:
    "border border-band bg-[linear-gradient(180deg,#ffc34d_0%,#f5a000_100%)] text-[#140d00] shadow-[0_0_18px_rgba(255,178,36,0.22)] hover:bg-[linear-gradient(180deg,#ffd06b_0%,#ffb224_100%)] hover:shadow-[0_0_26px_rgba(255,178,36,0.38)] disabled:border-line-strong disabled:bg-none disabled:bg-raised disabled:text-fg-3 disabled:shadow-none",
  secondary:
    "border border-line-strong bg-white/[0.02] text-fg hover:border-band hover:bg-band-soft disabled:text-fg-3 disabled:hover:border-line-strong disabled:hover:bg-transparent",
  ghost: "border border-transparent text-fg-2 hover:text-band disabled:text-fg-3 disabled:hover:text-fg-3",
  long: "border border-up bg-up text-[#00140b] shadow-[0_0_18px_rgba(37,214,149,0.2)] hover:brightness-110 disabled:border-line-strong disabled:bg-raised disabled:text-fg-3 disabled:shadow-none",
  short: "border border-down bg-down text-[#1a0002] shadow-[0_0_18px_rgba(255,90,95,0.2)] hover:brightness-110 disabled:border-line-strong disabled:bg-raised disabled:text-fg-3 disabled:shadow-none",
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        "inline-flex items-center justify-center gap-2 font-mono font-semibold tracking-[0.01em] transition-all disabled:cursor-not-allowed",
        size === "sm" && "h-7 px-2.5 text-[11.5px]",
        size === "md" && "h-8 px-3.5 text-[12.5px]",
        size === "lg" && "h-11 px-5 text-[13.5px]",
        BUTTON[variant],
        className
      )}
    />
  );
}

/** Same look as Button, for links. */
export function ButtonLink({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonVariant; size?: "sm" | "md" | "lg" }) {
  return (
    <a
      {...props}
      className={cx(
        "inline-flex items-center justify-center gap-2 font-mono font-semibold tracking-[0.01em] transition-all",
        size === "sm" && "h-7 px-2.5 text-[11.5px]",
        size === "md" && "h-8 px-3.5 text-[12.5px]",
        size === "lg" && "h-11 px-5 text-[13.5px]",
        BUTTON[variant],
        className
      )}
    />
  );
}

/** A row of mutually exclusive options. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
  size = "md",
}: {
  value: T;
  options: { value: T; label: React.ReactNode; tone?: "up" | "down" }[];
  onChange: (v: T) => void;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="tablist" className={cx("inline-flex border border-line-strong bg-surface p-0.5", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              "flex-1 px-3 font-mono font-medium transition-colors",
              size === "sm" ? "h-6 text-[11.5px]" : "h-8 text-[12.5px]",
              active
                ? o.tone === "up"
                  ? "bg-up/15 text-up shadow-[inset_0_0_0_1px_rgba(37,214,149,0.4)]"
                  : o.tone === "down"
                    ? "bg-down/15 text-down shadow-[inset_0_0_0_1px_rgba(255,90,95,0.4)]"
                    : "bg-band-soft text-band shadow-[inset_0_0_0_1px_var(--color-band-dim)]"
                : "text-fg-3 hover:text-fg-2"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Numeric input with a label row, optional hint on the right and a unit suffix. */
export function NumberField({
  label,
  hint,
  value,
  onChange,
  suffix,
  step,
  min,
  invalid,
  disabled,
  id,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  step?: number | string;
  min?: number;
  invalid?: boolean;
  disabled?: boolean;
  id: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-[12px]">
        <label htmlFor={id} className="font-medium text-fg-2">
          {label}
        </label>
        {hint && <span className="font-mono text-[11px] text-fg-3">{hint}</span>}
      </div>
      <div
        className={cx(
          "flex h-10 items-center border bg-raised px-3 transition-colors focus-within:border-band focus-within:shadow-[0_0_0_3px_var(--color-band-soft)]",
          invalid ? "border-down/60" : "border-line-strong",
          disabled && "opacity-60"
        )}
      >
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={value}
          step={step}
          min={min}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent font-mono text-[14px] text-fg outline-none placeholder:text-fg-3"
        />
        {suffix && <span className="ml-2 shrink-0 font-mono text-[11px] text-fg-3">{suffix}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout and display
// ---------------------------------------------------------------------------

export function Panel({
  title,
  label,
  actions,
  children,
  className,
  bodyClassName,
  signal,
}: {
  title?: React.ReactNode;
  /** Mono tab label cut into the top border. */
  label?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  signal?: boolean;
}) {
  return (
    <section data-label={label} className={cx("frame", signal && "frame-signal", className)}>
      {(title || actions) && (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 pt-0.5">
          <h2 className="text-[13px] font-semibold tracking-tight text-fg">{title}</h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx(bodyClassName ?? "p-4")}>{children}</div>
    </section>
  );
}

/** Label above a value, for stat strips. */
export function Stat({
  label,
  value,
  sub,
  tone,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "up" | "down" | "band" | "muted";
  className?: string;
}) {
  return (
    <div className={cx("min-w-0", className)}>
      <div className="kicker truncate !text-[10px]">{label}</div>
      <div
        className={cx(
          "mt-1.5 truncate font-mono text-[16px] font-semibold tracking-tight",
          tone === "up" && "text-up",
          tone === "down" && "text-down",
          tone === "band" && "text-band",
          tone === "muted" && "text-fg-2",
          !tone && "text-fg"
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-1 truncate text-[12px] text-fg-3">{sub}</div>}
    </div>
  );
}

/** Label on the left, value on the right; for summaries. */
export function Row({
  label,
  value,
  tone,
  strong,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  tone?: "up" | "down" | "band" | "muted";
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[3px] text-[13px]">
      <span className="text-fg-3">{label}</span>
      <span
        className={cx(
          "text-right font-mono text-[12.5px]",
          strong ? "font-semibold" : "",
          tone === "up" && "text-up",
          tone === "down" && "text-down",
          tone === "band" && "text-band",
          tone === "muted" && "text-fg-2",
          !tone && "text-fg"
        )}
      >
        {value}
      </span>
    </div>
  );
}

export function Tag({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "up" | "down" | "band" | "warn";
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex h-5 items-center border px-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.06em]",
        tone === "neutral" && "border-line-strong text-fg-2",
        tone === "up" && "border-up/40 bg-up/10 text-up",
        tone === "down" && "border-down/40 bg-down/10 text-down",
        (tone === "band" || tone === "warn") && "border-band-dim bg-band-soft text-band",
        className
      )}
    >
      {children}
    </span>
  );
}

export function Dot({ tone }: { tone: "up" | "down" | "muted" | "band" }) {
  return (
    <span
      aria-hidden
      className={cx(
        "led",
        tone === "up" && "led-on",
        tone === "down" && "led-off",
        tone === "band" && "led-band"
      )}
    />
  );
}

/** Thin horizontal meter, 0–100. */
export function Meter({ pct, tone = "neutral" }: { pct: number; tone?: "neutral" | "band" | "down" | "up" }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="h-1 w-full overflow-hidden bg-raised">
      <div
        className={cx(
          "h-full",
          tone === "neutral" && "bg-fg-2",
          tone === "band" && "bg-band shadow-[0_0_8px_var(--color-band)]",
          tone === "down" && "bg-down",
          tone === "up" && "bg-up"
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function Notice({
  tone = "neutral",
  children,
  action,
  className,
}: {
  tone?: "neutral" | "warn" | "error";
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "flex flex-col gap-2.5 border border-l-[3px] px-3.5 py-2.5 text-[13px] sm:flex-row sm:items-start sm:justify-between sm:gap-3",
        tone === "neutral" && "border-line-strong border-l-fg-3 bg-surface text-fg-2",
        tone === "warn" && "border-band-dim border-l-band bg-[linear-gradient(90deg,rgba(255,178,36,0.07),transparent_50%)] text-fg",
        tone === "error" && "border-down/40 border-l-down bg-[linear-gradient(90deg,rgba(255,90,95,0.08),transparent_50%)] text-fg",
        className
      )}
    >
      <div className="min-w-0">{children}</div>
      {action && <div className="shrink-0 self-start">{action}</div>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-12 text-center font-mono text-[12px] text-fg-3">{children}</div>;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={cx("h-3.5 w-3.5 animate-spin", className)} aria-hidden>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14.5 8A6.5 6.5 0 0 0 8 1.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Table cell helpers so every table shares spacing and alignment. */
export function Th({ children, align = "left", className }: { children?: React.ReactNode; align?: "left" | "right"; className?: string }) {
  return (
    <th
      className={cx(
        "h-9 whitespace-nowrap border-b border-line-strong px-3 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-fg-3 first:pl-4 last:pr-4",
        align === "right" ? "text-right" : "text-left",
        className
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, align = "left", className }: { children?: React.ReactNode; align?: "left" | "right"; className?: string }) {
  return (
    <td
      className={cx(
        "h-11 whitespace-nowrap border-b border-line px-3 text-[13px] first:pl-4 last:pr-4",
        align === "right" ? "text-right font-mono text-[12.5px]" : "text-left",
        className
      )}
    >
      {children}
    </td>
  );
}

export function toneOf(value: number): "up" | "down" | "muted" {
  if (Math.abs(value) < 0.005) return "muted";
  return value > 0 ? "up" : "down";
}
