"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import { Wordmark, cx } from "../ui";
import { CHAPTERS, chapterIndex, num } from "./nav";

const REPO = "https://github.com/bigmantech001/Wickless";
const TOP_LINKS = [
  ["App", "/app"],
  ["Atlas", "/atlas"],
  ["Blink", "/blink"],
  ["GitHub", REPO],
] as const;

/**
 * Manual chrome: a top bar, a numbered chapter strip (a ruler, not a sidebar)
 * and, on phones, a contents bottom sheet with chapters and this page's sections.
 */
export function DocsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const active = chapterIndex(pathname);
  const [sheet, setSheet] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);

  // Keep the active chapter visible in the strip when it overflows.
  useEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>("[aria-current='page']");
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="wrap-head flex h-14 items-center gap-4">
          <Link href="/" aria-label="Wickless home" className="shrink-0">
            <Wordmark compactOnMobile sub="field manual" />
          </Link>
          <span className="hidden h-6 w-px bg-line-strong sm:block" aria-hidden />
          <Link href="/docs" className="hidden font-mono text-[11px] uppercase tracking-[0.22em] text-fg-2 hover:text-band sm:block">
            Manual
          </Link>
          <nav className="ml-auto hidden items-center md:flex" aria-label="Elsewhere">
            {TOP_LINKS.map(([label, href]) => (
              <a
                key={href}
                href={href}
                {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
                className="px-3 py-2 font-mono text-[11px] uppercase tracking-[0.18em] text-fg-3 transition-colors hover:text-band"
              >
                {label}
              </a>
            ))}
          </nav>
          <button
            type="button"
            onClick={() => setSheet(true)}
            aria-haspopup="dialog"
            className="ml-auto flex h-9 items-center gap-2 border border-line-strong bg-surface px-3 font-mono text-[11px] uppercase tracking-[0.14em] text-fg-2 active:bg-raised md:hidden"
          >
            <span className="text-band">{active >= 0 ? num(active) : "--"}</span>
            Contents
          </button>
        </div>

        {/* Chapter strip */}
        <div className="border-t border-line">
          <div
            ref={stripRef}
            className="wrap-head overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="Chapters"
          >
            {/* Centred when it fits; w-max + auto margins still scroll from the first chapter when it doesn't. */}
            <div className="mx-auto flex w-max">
            {CHAPTERS.map((c, i) => {
              const on = i === active;
              return (
                <Link
                  key={c.href}
                  href={c.href}
                  aria-current={on ? "page" : undefined}
                  className={cx(
                    "group relative flex h-10 shrink-0 items-center gap-2 border-r border-line px-3.5 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors first:border-l",
                    on ? "bg-band-soft text-band" : "text-fg-3 hover:bg-raised hover:text-fg-2"
                  )}
                >
                  <span className={cx("tabular-nums", on ? "text-band" : "text-fg-3/70")}>{num(i)}</span>
                  <span className="whitespace-nowrap">{c.short}</span>
                  <span
                    className={cx(
                      "absolute inset-x-0 top-0 h-[2px]",
                      on ? "bg-band shadow-[0_0_10px_rgba(255,178,36,0.6)]" : "bg-transparent"
                    )}
                  />
                </Link>
              );
            })}
            </div>
          </div>
        </div>
      </header>

      {children}

      <ContentsSheet open={sheet} onClose={() => setSheet(false)} active={active} pathname={pathname} />
    </div>
  );
}

/** Phone contents: a bottom sheet with every chapter and the current page's sections. */
function ContentsSheet({ open, onClose, active, pathname }: { open: boolean; onClose: () => void; active: number; pathname: string }) {
  const [sections, setSections] = useState<{ id: string; text: string; n: string }[]>([]);

  useEffect(() => {
    if (!open) return;
    // Read the sections from the article each time the sheet opens (in a frame callback, not during the effect).
    const raf = requestAnimationFrame(() => setSections(readSections()));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, pathname]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label="Close contents"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className={cx("fixed inset-0 z-[55] bg-black/60 transition-opacity duration-200", open ? "opacity-100" : "pointer-events-none opacity-0")}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Contents"
        aria-hidden={!open}
        className={cx(
          "fixed inset-x-0 bottom-0 z-[60] flex max-h-[86dvh] flex-col border-t border-band-dim bg-surface transition-transform duration-[250ms] ease-[cubic-bezier(.2,.7,.2,1)]",
          open ? "translate-y-0 shadow-[0_-24px_60px_rgba(0,0,0,0.6)]" : "invisible translate-y-full"
        )}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-band">┤ contents ├</span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 border border-line-strong px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-fg-2 active:bg-raised"
          >
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {sections.length > 0 && (
            <div className="border-b border-line px-4 py-3">
              <div className="pb-1 font-mono text-[10px] uppercase tracking-[0.2em] text-fg-3">On this page</div>
              {sections.map((s) => (
                <a key={s.id} href={`#${s.id}`} onClick={onClose} className="flex min-h-11 items-center gap-3 text-[14.5px] text-fg-2 active:text-band">
                  <span className="w-9 font-mono text-[11px] text-band">{s.n}</span>
                  {s.text}
                </a>
              ))}
            </div>
          )}
          <div className="px-4 py-3">
            <div className="pb-1 font-mono text-[10px] uppercase tracking-[0.2em] text-fg-3">Chapters</div>
            {CHAPTERS.map((c, i) => (
              <Link
                key={c.href}
                href={c.href}
                onClick={onClose}
                className={cx("flex min-h-[52px] items-center gap-3 border-b border-line/60 last:border-0", i === active ? "text-band" : "text-fg")}
              >
                <span className={cx("w-9 font-mono text-[12px]", i === active ? "text-band" : "text-fg-3")}>{num(i)}</span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold">{c.title}</span>
                  <span className="block truncate text-[12.5px] text-fg-3">{c.blurb}</span>
                </span>
              </Link>
            ))}
          </div>
          <div className="border-t border-line px-4 py-3">
            <div className="pb-1 font-mono text-[10px] uppercase tracking-[0.2em] text-fg-3">Elsewhere</div>
            {TOP_LINKS.map(([label, href]) =>
              href.startsWith("http") ? (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  onClick={onClose}
                  className="flex min-h-11 items-center gap-3 text-[14.5px] text-fg-2 active:text-band"
                >
                  <span className="w-9 font-mono text-[11px] text-band">↗</span>
                  {label}
                </a>
              ) : (
                <Link key={href} href={href} onClick={onClose} className="flex min-h-11 items-center gap-3 text-[14.5px] text-fg-2 active:text-band">
                  <span className="w-9 font-mono text-[11px] text-band">→</span>
                  {label}
                </Link>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function readSections() {
  return Array.from(document.querySelectorAll<HTMLElement>("article [data-sec]")).map((h) => ({
    id: h.id,
    text: h.dataset.title ?? h.textContent ?? "",
    n: h.dataset.sec ?? "",
  }));
}
