"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ButtonLink, Wordmark, cx } from "../ui";

/**
 * Phone and tablet menu for the marketing pages: a burger that opens a left
 * drawer. Closes on the backdrop, the Close button, Esc and any link tap.
 * Rendered as a sibling of the sticky nav, never inside it: the nav's
 * backdrop-filter would become the containing block for `position: fixed`.
 */
export function MobileMenu({
  links,
  repo,
  open,
  onClose,
}: {
  links: readonly (readonly [string, string])[];
  repo: string;
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className={cx(
          "fixed inset-0 z-[55] bg-black/60 backdrop-blur-[2px] transition-opacity duration-200",
          open ? "opacity-100" : "pointer-events-none opacity-0"
        )}
      />
      <div
        id="site-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!open}
        className={cx(
          "fixed inset-y-0 left-0 z-[60] flex h-dvh w-[min(88vw,320px)] flex-col border-r border-line-strong bg-surface transition-transform duration-[250ms] ease-[cubic-bezier(.2,.7,.2,1)]",
          open ? "translate-x-0 shadow-[24px_0_60px_rgba(0,0,0,0.55)]" : "invisible -translate-x-full"
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
          <Link href="/" onClick={onClose} aria-label="Wickless home">
            <Wordmark sub="soft-liquidation perps" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="h-9 border border-line-strong px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-fg-2 active:bg-raised"
          >
            Close
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto py-3" aria-label="Site">
          <div className="px-4 pb-2 pt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-band/80">Sections</div>
          {links.map(([label, href], i) => {
            const active = !href.includes("#") && pathname === href;
            return (
              <Link
                key={href}
                href={href}
                onClick={onClose}
                className={cx(
                  "flex min-h-12 items-center gap-3 border-l-2 px-4 text-[15px] transition-colors active:bg-raised",
                  active ? "border-band bg-band-soft text-band" : "border-transparent text-fg"
                )}
              >
                <span className="w-6 font-mono text-[11px] text-fg-3">{String(i + 1).padStart(2, "0")}</span>
                {label}
              </Link>
            );
          })}
          <div className="mt-4 border-t border-line px-4 pb-2 pt-4 font-mono text-[10px] uppercase tracking-[0.2em] text-band/80">More</div>
          {[
            ["Solana Blink", "/blink"],
            ["Source on GitHub", repo],
          ].map(([label, href]) => (
            <a
              key={href}
              href={href}
              onClick={onClose}
              {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
              className="flex min-h-12 items-center border-l-2 border-transparent px-4 pl-[3.25rem] text-[15px] text-fg-2 active:bg-raised"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="shrink-0 border-t border-line p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <ButtonLink href="/app" variant="primary" size="lg" className="w-full justify-center">
            Launch app
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}

export function Burger({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={open ? "Close menu" : "Open menu"}
      aria-expanded={open}
      aria-controls="site-menu"
      className="burger flex h-9 w-9 shrink-0 flex-col items-center justify-center gap-1 border border-line-strong bg-surface text-fg active:bg-raised lg:hidden"
    >
      <span />
      <span />
      <span />
    </button>
  );
}
