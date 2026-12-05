"use client";

import { useEffect, useState } from "react";
import { cx } from "../ui";
import { readSections } from "./DocsShell";

/** "On this page": the article's numbered sections, the one in view lit. */
export function Toc() {
  const [items, setItems] = useState<{ id: string; text: string; n: string }[]>([]);
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setItems(readSections()));
    const heads = Array.from(document.querySelectorAll<HTMLElement>("article [data-sec]"));
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setCurrent(visible[0].target.id);
      },
      { rootMargin: "-120px 0px -65% 0px" }
    );
    heads.forEach((h) => io.observe(h));
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  if (items.length === 0) return null;
  return (
    <nav aria-label="On this page">
      <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-fg-3">On this page</div>
      <ol className="mt-3 space-y-0.5">
        {items.map((s) => {
          const on = s.id === (current ?? items[0]?.id);
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className={cx(
                  "flex gap-2.5 py-1.5 text-[13px] leading-snug transition-colors",
                  on ? "text-fg" : "text-fg-3 hover:text-fg-2"
                )}
              >
                <span className={cx("w-8 shrink-0 font-mono text-[11px] tabular-nums", on ? "text-band" : "text-fg-3/70")}>{s.n}</span>
                <span>{s.text}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** A thin amber bar that fills as the article is read. */
export function ReadingProgress() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      setP(max > 0 ? Math.min(1, scrollY / max) : 0);
    };
    const raf = requestAnimationFrame(onScroll);
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
    };
  }, []);
  return (
    <div className="flex items-center gap-3">
      <div className="h-[3px] flex-1 bg-line">
        <div className="h-full bg-band shadow-[0_0_8px_rgba(255,178,36,0.6)]" style={{ width: `${p * 100}%` }} />
      </div>
      <span className="w-9 text-right font-mono text-[10.5px] tabular-nums text-fg-3">{Math.round(p * 100)}%</span>
    </div>
  );
}
