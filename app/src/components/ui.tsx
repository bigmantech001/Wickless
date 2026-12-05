"use client";

import React from "react";
import { clsx } from "clsx";

export const cx = clsx;

// ---------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------

/** A candle body with its lower wick cut off: the product in one glyph. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cx("h-4 w-4", className)}>
      <rect x="7.25" y="1" width="1.5" height="3" fill="currentColor" />
      <rect x="4.5" y="4" width="7" height="8" rx="1" fill="currentColor" />
      <rect x="7.25" y="13.5" width="1.5" height="1.5" fill="var(--color-band)" />
    </svg>
  );
}

export function Wordmark({ className, compactOnMobile }: { className?: string; compactOnMobile?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight text-fg", className)}>
      <LogoMark />
      <span className={cx(compactOnMobile && "hidden sm:inline")}>Wickless</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

type ButtonVariant = "primary" | "secondary" | "ghost" | "long" | "short";

const BUTTON: Record<ButtonVariant, string> = {
  primary: "bg-fg text-canvas hover:bg-white disabled:bg-raised disabled:text-fg-3",
  secondary: "border border-line-strong bg-raised text-fg hover:border-fg-3 disabled:text-fg-3 disabled:hover:border-line-strong",
  ghost: "text-fg-2 hover:bg-raised hover:text-fg disabled:text-fg-3 disabled:hover:bg-transparent",
  long: "bg-up text-canvas hover:brightness-110 disabled:bg-raised disabled:text-fg-3",
  short: "bg-down text-canvas hover:brightness-110 disabled:bg-raised disabled:text-fg-3",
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
        "inline-flex items-center justify-center gap-1.5 rounded-sm font-medium transition-colors disabled:cursor-not-allowed",
        size === "sm" && "h-7 px-2.5 text-[12px]",
        size === "md" && "h-8 px-3 text-[13px]",
        size === "lg" && "h-10 px-4 text-[14px]",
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
    <div role="tablist" className={cx("inline-flex rounded-sm border border-line bg-canvas p-0.5", className)}>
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
              "flex-1 rounded-[3px] px-3 font-medium transition-colors",
              size === "sm" ? "h-6 text-[12px]" : "h-7 text-[13px]",
              active
                ? o.tone === "up"
                  ? "bg-up/15 text-up"
                  : o.tone === "down"
                    ? "bg-down/15 text-down"
                    : "bg-raised text-fg"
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
        <label htmlFor={id} className="text-fg-2">
          {label}
        </label>
        {hint && <span className="text-fg-3">{hint}</span>}
      </div>
      <div
        className={cx(
          "flex h-9 items-center rounded-sm border bg-canvas px-2.5 transition-colors focus-within:border-fg-3",
          invalid ? "border-down/60" : "border-line",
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
          className="w-full min-w-0 bg-transparent text-[14px] text-fg outline-none placeholder:text-fg-3"
        />
        {suffix && <span className="ml-2 shrink-0 text-[12px] text-fg-3">{suffix}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout and display
// ---------------------------------------------------------------------------

export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx("rounded-md border border-line bg-surface", className)}>
      {(title || actions) && (
        <header className="flex min-h-10 items-center justify-between gap-3 border-b border-line px-4">
          <h2 className="text-[13px] font-medium text-fg">{title}</h2>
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
      <div className="truncate text-[12px] text-fg-3">{label}</div>
      <div
        className={cx(
          "mt-0.5 truncate text-[14px] font-medium",
          tone === "up" && "text-up",
          tone === "down" && "text-down",
          tone === "band" && "text-band",
          tone === "muted" && "text-fg-2",
          !tone && "text-fg"
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 truncate text-[12px] text-fg-3">{sub}</div>}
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
          "text-right",
          strong ? "font-medium" : "",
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
        "inline-flex h-5 items-center rounded-[3px] px-1.5 text-[11px] font-medium",
        tone === "neutral" && "bg-raised text-fg-2",
        tone === "up" && "bg-up/12 text-up",
        tone === "down" && "bg-down/12 text-down",
        tone === "band" && "bg-band-soft text-band",
        tone === "warn" && "bg-band-soft text-band",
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
        "inline-block h-1.5 w-1.5 shrink-0 rounded-full",
        tone === "up" && "bg-up",
        tone === "down" && "bg-down",
        tone === "band" && "bg-band",
        tone === "muted" && "bg-fg-3"
      )}
    />
  );
}

/** Thin horizontal meter, 0–100. */
export function Meter({ pct, tone = "neutral" }: { pct: number; tone?: "neutral" | "band" | "down" | "up" }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-raised">
      <div
        className={cx(
          "h-full rounded-full",
          tone === "neutral" && "bg-fg-2",
          tone === "band" && "bg-band",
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
        "flex items-start justify-between gap-3 rounded-sm border px-3 py-2 text-[13px]",
        tone === "neutral" && "border-line bg-raised text-fg-2",
        tone === "warn" && "border-band/30 bg-band-soft text-fg",
        tone === "error" && "border-down/30 bg-down/10 text-fg",
        className
      )}
    >
      <div className="min-w-0">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-10 text-center text-[13px] text-fg-3">{children}</div>;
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
        "h-8 whitespace-nowrap border-b border-line px-3 text-[12px] font-normal text-fg-3 first:pl-4 last:pr-4",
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
        "h-10 whitespace-nowrap border-b border-line/60 px-3 text-[13px] first:pl-4 last:pr-4",
        align === "right" ? "text-right" : "text-left",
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
