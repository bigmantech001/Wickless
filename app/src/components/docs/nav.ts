/**
 * The manual's single source of order: the chapter strip, the contents sheet,
 * the pager and the reading list all derive from this array.
 */
export type Chapter = {
  href: string;
  /** Full title, used on the page and in the pager. */
  title: string;
  /** One word or two for the chapter strip. */
  short: string;
  /** One line on what the chapter answers. */
  blurb: string;
};

export const CHAPTERS: Chapter[] = [
  { href: "/docs", title: "Overview", short: "Overview", blurb: "What Wickless is and where everything lives" },
  { href: "/docs/mechanism", title: "How a band works", short: "Mechanism", blurb: "The exposure curve, keepers, and the life of one position" },
  { href: "/docs/trading", title: "Trading with a band", short: "Trading", blurb: "Opening, sizing, watching and closing a position" },
  { href: "/docs/liquidity", title: "Liquidity and keepers", short: "Liquidity", blurb: "The pool on the other side and who rebalances it" },
  { href: "/docs/evidence", title: "Evidence: Atlas and replay", short: "Evidence", blurb: "Real crash data and the on-chain replay, with numbers" },
  { href: "/docs/api", title: "Blink and HTTP API", short: "Blink & API", blurb: "The Solana Action, share cards and the app's server routes" },
  { href: "/docs/program", title: "Program reference", short: "Program", blurb: "Instructions, accounts, limits and errors" },
  { href: "/docs/run", title: "Run it yourself", short: "Run it", blurb: "Commands, environment, the devnet deploy and the repo map" },
  { href: "/docs/limits", title: "Limits and FAQ", short: "Limits", blurb: "What is real, what is a demo, and what is missing" },
];

export function chapterIndex(href: string) {
  return CHAPTERS.findIndex((c) => c.href === href);
}

export function neighbours(href: string) {
  const i = chapterIndex(href);
  return { prev: i > 0 ? CHAPTERS[i - 1] : undefined, next: i >= 0 ? CHAPTERS[i + 1] : undefined };
}

export const num = (i: number) => String(i + 1).padStart(2, "0");
