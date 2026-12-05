import Link from "next/link";
import React from "react";
import { CHAPTERS, chapterIndex, neighbours, num } from "./nav";
import { ReadingProgress, Toc } from "./Rail";

/** Server-safe class join (ui.tsx is a client module). */
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/* ------------------------------------------------------------------ Page */

/**
 * One chapter: a sticky chapter marker on the left (outlined numeral, progress,
 * source files), the article in the middle, numbered contents on the right.
 */
export function DocPage({
  href,
  lead,
  sources = [],
  children,
}: {
  href: string;
  lead: React.ReactNode;
  /** Repo paths this chapter was written from. */
  sources?: string[];
  children: React.ReactNode;
}) {
  const i = chapterIndex(href);
  const ch = CHAPTERS[i];
  const { prev, next } = neighbours(href);

  return (
    <main className="wrap pb-24 pt-10 sm:pt-14">
      <div className="grid gap-10 xl:grid-cols-[190px_minmax(0,740px)_210px] xl:justify-between">
        {/* Chapter marker */}
        <aside className="hidden xl:block">
          <div className="sticky top-[132px]">
            <div
              className="select-none font-mono text-[112px] font-bold leading-[0.8] tracking-[-0.06em] text-transparent [-webkit-text-stroke:1px_#5c4310]"
              aria-hidden
            >
              {num(i)}
            </div>
            <div className="mt-5 font-mono text-[10.5px] uppercase tracking-[0.2em] text-fg-3">
              Chapter {num(i)} / {num(CHAPTERS.length - 1)}
            </div>
            <div className="mt-1.5 text-[14px] font-semibold leading-snug text-fg">{ch.title}</div>
            <div className="mt-5">
              <ReadingProgress />
            </div>
            {sources.length > 0 && (
              <div className="mt-8">
                <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-fg-3">Written from</div>
                <ul className="mt-2.5 space-y-1.5">
                  {sources.map((s) => (
                    <li key={s} className="font-mono text-[11px] leading-snug text-fg-3 [overflow-wrap:anywhere]">
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </aside>

        <article className="min-w-0">
          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.18em]">
            <span className="text-band">Chapter {num(i)}</span>
            <span className="h-px flex-1 bg-gradient-to-r from-line-strong to-transparent" aria-hidden />
          </div>
          <h1 className="mt-4 text-[clamp(34px,5vw,56px)] font-extrabold leading-[1.02] tracking-[-0.04em] text-fg">{ch.title}</h1>
          <div data-label="in short" className="frame frame-signal mt-8 px-5 pb-5 pt-6 text-[16.5px] leading-[1.7] text-fg-2 [&_strong]:text-fg">
            {lead}
          </div>
          {sources.length > 0 && (
            <p className="mt-4 font-mono text-[11px] leading-relaxed text-fg-3 xl:hidden [overflow-wrap:anywhere]">
              Written from {sources.join(" · ")}
            </p>
          )}

          <div className="mt-2">{children}</div>

          <Pager prev={prev} next={next} />
        </article>

        <aside className="hidden xl:block">
          <div className="sticky top-[132px] max-h-[calc(100vh-150px)] overflow-y-auto pb-6">
            <Toc />
          </div>
        </aside>
      </div>
    </main>
  );
}

function Pager({ prev, next }: { prev?: (typeof CHAPTERS)[number]; next?: (typeof CHAPTERS)[number] }) {
  const cell = (c: (typeof CHAPTERS)[number] | undefined, dir: "Previous" | "Next") =>
    c ? (
      <Link
        href={c.href}
        className={cx(
          "group frame frame-hover flex min-h-[112px] flex-col justify-between p-5",
          dir === "Next" && "sm:items-end sm:text-right"
        )}
      >
        <span className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-fg-3">
          {dir} · <span className="text-band">{num(chapterIndex(c.href))}</span>
        </span>
        <span className="mt-4 text-[19px] font-bold tracking-tight text-fg transition-colors group-hover:text-band">{c.title}</span>
        <span className="mt-1 text-[13px] text-fg-3">{c.blurb}</span>
      </Link>
    ) : (
      <div className="hidden sm:block" />
    );
  return (
    <nav aria-label="Chapters" className="mt-20 grid gap-3 border-t border-line pt-8 sm:grid-cols-2">
      {cell(prev, "Previous")}
      {cell(next, "Next")}
    </nav>
  );
}

/* ------------------------------------------------------------------ Prose */

export function H2({ id, n, title }: { id: string; n: string; title: string }) {
  return (
    <h2
      id={id}
      data-sec={n}
      data-title={title}
      className="mt-16 flex scroll-mt-32 items-baseline gap-4 border-t border-line pt-7 text-[25px] font-bold leading-tight tracking-[-0.02em] text-fg"
    >
      <span className="shrink-0 font-mono text-[13px] font-semibold tracking-normal text-band">§{n}</span>
      <span>{title}</span>
    </h2>
  );
}

export function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-9 font-mono text-[12px] font-semibold uppercase tracking-[0.16em] text-fg">{children}</h3>;
}

export function P({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cx("mt-5 text-[16px] leading-[1.78] text-fg-2 [&_strong]:font-semibold [&_strong]:text-fg", className)}>{children}</p>;
}

export function A({ href, children }: { href: string; children: React.ReactNode }) {
  const external = href.startsWith("http");
  const cls = "text-band underline decoration-band-dim underline-offset-[3px] transition-colors hover:decoration-band";
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

/** Inline code. */
export function C({ children }: { children: React.ReactNode }) {
  return (
    <code className="border border-line bg-raised px-[5px] py-[1px] font-mono text-[0.84em] text-fg [overflow-wrap:anywhere]">{children}</code>
  );
}

export function UL({ children }: { children: React.ReactNode }) {
  return (
    <ul className="mt-5 space-y-2.5 text-[16px] leading-[1.7] text-fg-2 [&_strong]:text-fg [&>li]:relative [&>li]:pl-6 [&>li]:before:absolute [&>li]:before:left-0 [&>li]:before:top-[0.72em] [&>li]:before:h-px [&>li]:before:w-3 [&>li]:before:bg-band">
      {children}
    </ul>
  );
}

export function OL({ children }: { children: React.ReactNode }) {
  return (
    <ol className="mt-5 space-y-3 text-[16px] leading-[1.7] text-fg-2 [counter-reset:ol] [&_strong]:text-fg [&>li]:relative [&>li]:pl-10 [&>li]:[counter-increment:ol] [&>li]:before:absolute [&>li]:before:left-0 [&>li]:before:top-[0.2em] [&>li]:before:font-mono [&>li]:before:text-[12px] [&>li]:before:text-band [&>li]:before:content-[counter(ol,decimal-leading-zero)]">
      {children}
    </ol>
  );
}

/**
 * Dotted-leader ledger, like a parts list: label ........ value.
 * Stacks on phones.
 */
export function Ledger({ rows, className }: { rows: [React.ReactNode, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cx("mt-6 border-y border-line py-2", className)}>
      {rows.map(([k, v], i) => (
        <div key={i} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:gap-0">
          <dt className="shrink-0 text-[14.5px] text-fg-2">{k}</dt>
          <span className="mx-3 hidden min-w-6 flex-1 -translate-y-1 border-b border-dotted border-line-strong sm:block" aria-hidden />
          <dd className="min-w-0 font-mono text-[13px] text-fg sm:max-w-[62%] sm:text-right [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Table({ head, rows, minWidth = 600, label }: { head: string[]; rows: React.ReactNode[][]; minWidth?: number; label?: string }) {
  return (
    <div data-label={label} className="frame mt-6">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13.5px]" style={{ minWidth }}>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} className="whitespace-nowrap px-4 pb-2.5 pt-4 font-mono text-[10.5px] font-medium uppercase tracking-[0.16em] text-fg-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-line align-top">
                {r.map((c, j) => (
                  <td key={j} className={cx("px-4 py-3 leading-relaxed", j === 0 ? "font-mono text-[12.5px] text-fg" : "text-fg-2")}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const NOTE_TONE = {
  caveat: "bg-band",
  risk: "bg-down",
  info: "bg-line-strong",
} as const;

export function Note({ label = "note", tone = "info", children }: { label?: string; tone?: keyof typeof NOTE_TONE; children: React.ReactNode }) {
  return (
    <aside data-label={label} className="frame relative mt-7 px-5 pb-4 pt-5 text-[14.5px] leading-[1.7] text-fg-2 [&_strong]:text-fg">
      <span className={cx("absolute -left-px bottom-0 top-0 w-[2px]", NOTE_TONE[tone])} aria-hidden />
      {children}
    </aside>
  );
}

export function Pre({ label = "shell", children }: { label?: string; children: string }) {
  return (
    <figure data-label={label} className="frame mt-6">
      <pre className="overflow-x-auto px-4 pb-4 pt-5 font-mono text-[12.5px] leading-[1.75] text-fg-2">{children}</pre>
    </figure>
  );
}

/** Numbered stage cards for a process. */
export function Stages({ items }: { items: { title: string; body: React.ReactNode }[] }) {
  return (
    <ol className="mt-7 grid gap-px border border-line bg-line sm:grid-cols-2">
      {items.map((s, i) => (
        <li key={s.title} className="bg-surface p-5">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-band">Stage {num(i)}</div>
          <div className="mt-2 text-[16px] font-bold text-fg">{s.title}</div>
          <div className="mt-1.5 text-[14px] leading-relaxed text-fg-2">{s.body}</div>
        </li>
      ))}
    </ol>
  );
}

/** A row of measured figures. */
export function Figures({ items }: { items: { value: string; label: string; tone?: "band" | "down" | "up" }[] }) {
  return (
    <div className="mt-7 grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
      {items.map((f) => (
        <div key={f.label} className="bg-surface px-4 py-4">
          <div
            className={cx(
              "font-mono text-[24px] font-bold leading-none tracking-tight",
              f.tone === "band" ? "text-band" : f.tone === "down" ? "text-down" : f.tone === "up" ? "text-up" : "text-fg"
            )}
          >
            {f.value}
          </div>
          <div className="mt-2 text-[12px] leading-snug text-fg-3">{f.label}</div>
        </div>
      ))}
    </div>
  );
}
