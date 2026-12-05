"use client";

import { useEffect } from "react";

type Effect = "up" | "blur" | "zoom" | "left" | "right";

/** Head and body entrance per section, in page order (cycled). */
const SECTION_EFFECTS: [Effect, Effect][] = [
  ["blur", "up"],
  ["left", "up"],
  ["blur", "zoom"],
  ["left", "right"],
  ["blur", "up"],
  ["left", "zoom"],
  ["blur", "up"],
  ["left", "up"],
];

function mark(el: Element, effect: Effect, delay = 0) {
  if (!(el instanceof HTMLElement) || el.dataset.reveal) return;
  el.dataset.reveal = effect;
  if (delay) el.style.setProperty("--reveal-delay", `${delay}ms`);
}

/**
 * Scroll reveal for the landing page: the hero plays on load, section heads and their card
 * grids stagger in as they enter the viewport. Runs once per element; nothing is hidden before
 * this runs, and reduced motion skips it.
 */
export function useReveal(rootSelector: string) {
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const root = document.querySelector(rootSelector);
    if (!root) return;

    const hero = root.querySelector("[data-hero]");
    if (hero) {
      Array.from(hero.children).forEach((c, i) => {
        if (c instanceof HTMLElement && "heroWidget" in c.dataset) mark(c, "zoom", 120 + i * 110);
        else mark(c, "up", 60 + i * 110);
      });
    }
    root.querySelectorAll("[data-reveal-group]").forEach((g) => {
      if (g.closest("section[data-section]")) return;
      Array.from(g.children).forEach((c, i) => mark(c, "up", i * 90));
    });
    root.querySelectorAll("section[data-section]").forEach((section, si) => {
      const [headFx, bodyFx] = SECTION_EFFECTS[si % SECTION_EFFECTS.length];
      const head = section.querySelector("[data-head]");
      if (head) Array.from(head.children).forEach((c, i) => mark(c, headFx, i * 110));
      section.querySelectorAll("[data-reveal-group]").forEach((g) => {
        Array.from(g.children).forEach((c, i) => mark(c, bodyFx, 60 + Math.min(i, 8) * 85));
      });
      section.querySelectorAll("[data-reveal-one]").forEach((el, i) => mark(el, bodyFx, 100 + i * 60));
    });

    document.documentElement.classList.add("reveal-ready");
    const pending = new Set(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    const show = (el: Element) => {
      el.classList.add("is-in");
      pending.delete(el as HTMLElement);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          show(e.target);
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.1 }
    );
    pending.forEach((el) => io.observe(el));
    // Fallback where IntersectionObserver fires late: reveal whatever has scrolled into view.
    let raf = 0;
    const sweep = () => {
      raf = 0;
      const limit = window.innerHeight * 0.95;
      pending.forEach((el) => {
        if (el.getBoundingClientRect().top < limit) show(el);
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(sweep);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    const first = window.setTimeout(sweep, 350);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.clearTimeout(first);
      if (raf) cancelAnimationFrame(raf);
      document.documentElement.classList.remove("reveal-ready");
    };
  }, [rootSelector]);
}
