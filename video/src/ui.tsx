import React from "react";
import { AbsoluteFill, Freeze, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import footage from "./footage.json";
import { C, mono, sans } from "./theme";
import { T, scene, wordAt } from "./timing";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const expo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const soft = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const ramp = (f: number, a: number, b: number, from = 0, to = 1, easing?: (t: number) => number) =>
  interpolate(f, [a, Math.max(a + 1, b)], [from, to], { ...clamp, easing });

/** Scene-local frame plus word and line cues (all scene-local). */
export function useCue(id: string) {
  const s = scene(id);
  const f = useCurrentFrame();
  const rel = (w: string, n = 0) => wordAt(id, w, n) - s.from;
  const line = (i: number) => s.lines[i].startFrame - s.from;
  const lineEnd = (i: number) => s.lines[i].words[s.lines[i].words.length - 1].end - s.from;
  return { s, f, rel, line, lineEnd, dur: s.durationInFrames };
}

export const Fill: React.FC<{ children: React.ReactNode; bg?: string }> = ({ children, bg = C.canvas }) => (
  <AbsoluteFill style={{ background: bg, fontFamily: sans, color: C.fg, overflow: "hidden" }}>{children}</AbsoluteFill>
);

/** Mono tag: `[01] / problem`, the way the app labels its own sections. */
export const Tag: React.FC<{ n: string; children: React.ReactNode; at?: number; color?: string; style?: React.CSSProperties }> = ({ n, children, at = 0, color = C.band, style }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ fontFamily: mono, fontSize: 20, letterSpacing: "0.16em", textTransform: "uppercase", display: "flex", gap: 14, opacity: ramp(f, at, at + 8), ...style }}>
      <span style={{ color }}>[{n}]</span>
      <span style={{ color: C.fg3 }}>/ {children}</span>
    </div>
  );
};

/** A headline that arrives on a spoken word: one hard cut in, no drift. */
export const Say: React.FC<{ at: number; out?: number; size?: number; color?: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ at, out, size = 76, color = C.fg, children, style }) => {
  const f = useCurrentFrame();
  if (f < at || (out != null && f >= out)) return null;
  const p = ramp(f, at, at + 7, 0, 1, expo);
  return (
    <div style={{ fontFamily: sans, fontWeight: 800, fontSize: size, lineHeight: 1.02, letterSpacing: "-0.04em", color, opacity: p, transform: `translateY(${(1 - p) * 10}px)`, ...style }}>{children}</div>
  );
};

export const Mono: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size = 18, color = C.fg3, style }) => (
  <div style={{ fontFamily: mono, fontSize: size, letterSpacing: "0.12em", textTransform: "uppercase", color, ...style }}>{children}</div>
);

// ---------------------------------------------------------------------------
// Recorded footage in a plain window, with a camera that eases between keyframes
// ---------------------------------------------------------------------------

interface Clip { file: string; width: number; height: number; durationFrames: number; marks: Record<string, number> }
const LIB = footage as unknown as Record<string, Clip>;
export const markOf = (name: string, m: string) => LIB[name]?.marks?.[m] ?? 0;
const PAGE = { w: 1600, h: 900 };
export interface Cam { f: number; x?: number; y?: number; z?: number }

function camAt(f: number, cams: Cam[]) {
  const pts = cams.map((c) => ({ f: c.f, z: c.z ?? 1, x: c.x ?? PAGE.w / 2, y: c.y ?? PAGE.h / 2 }));
  if (!pts.length) return { z: 1, x: PAGE.w / 2, y: PAGE.h / 2 };
  if (f <= pts[0].f) return pts[0];
  for (let i = 1; i < pts.length; i++) {
    if (f <= pts[i].f) {
      const a = pts[i - 1], b = pts[i];
      const t = interpolate(f, [a.f, b.f], [0, 1], { ...clamp, easing: soft });
      return { z: a.z + (b.z - a.z) * t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  return pts[pts.length - 1];
}

/** `startFrom`: clip frame shown at local frame 0. The clip holds its last frame if the shot outlasts it. */
export const Browser: React.FC<{ name: string; url: string; width: number; left: number; top: number; startFrom?: number; cams?: Cam[]; stopAt?: number }> = ({ name, url, width, left, top, startFrom = 0, cams = [], stopAt }) => {
  const f = useCurrentFrame();
  const c = LIB[name];
  const bar = 40;
  const k = width / PAGE.w;
  const vh = PAGE.h * k;
  const cam = camAt(f, cams);
  const tx = Math.min(0, Math.max(width - PAGE.w * k * cam.z, width / 2 - cam.x * k * cam.z));
  const ty = Math.min(0, Math.max(vh - PAGE.h * k * cam.z, vh / 2 - cam.y * k * cam.z));
  const last = Math.min(c.durationFrames - 2, stopAt ?? Infinity);
  const video = <OffthreadVideo src={staticFile(c.file)} startFrom={startFrom} muted style={{ width: PAGE.w, height: PAGE.h }} />;
  const player = f + startFrom >= last ? <Freeze frame={Math.max(0, last - startFrom)}>{video}</Freeze> : <Sequence layout="none">{video}</Sequence>;
  return (
    <div style={{ position: "absolute", left, top, width, height: vh + bar, overflow: "hidden", background: C.surface, border: `1px solid ${C.lineStrong}` }}>
      <div style={{ height: bar, display: "flex", alignItems: "center", gap: 14, padding: "0 16px", borderBottom: `1px solid ${C.lineStrong}`, fontFamily: mono, fontSize: 15, color: C.fg2, letterSpacing: "0.03em" }}>
        <span style={{ width: 8, height: 8, background: C.band }} />
        {url}
        <span style={{ marginLeft: "auto", color: C.fg3, letterSpacing: "0.12em", fontSize: 13 }}>LIVE · SOLANA DEVNET</span>
      </div>
      <div style={{ position: "relative", width, height: vh, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: PAGE.w, height: PAGE.h, transformOrigin: "0 0", transform: `translate(${tx}px, ${ty}px) scale(${k * cam.z})` }}>{player}</div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Captions: the sentence being spoken, plain text, as written in script.json
// ---------------------------------------------------------------------------

const SENTENCES = T.scenes.flatMap((s) => s.lines).flatMap((l) => {
  const text = l.text.split(/(?<=[.?!])\s+/);
  const groups: { start: number; end: number }[] = [];
  let cur: { start: number; end: number } | null = null;
  for (const w of l.words) {
    cur = cur ? { start: cur.start, end: w.end } : { start: w.start, end: w.end };
    if (/[.?!]$/.test(w.word)) { groups.push(cur); cur = null; }
  }
  if (cur) groups.push(cur);
  if (groups.length !== text.length) return [{ text: l.text, start: l.words[0].start, end: l.words[l.words.length - 1].end }];
  return text.map((t, i) => ({ text: t, ...groups[i] }));
});

export const Captions: React.FC<{ until: number }> = ({ until }) => {
  const f = useCurrentFrame();
  if (f >= until) return null;
  const s = SENTENCES.find((x) => f >= x.start - 3 && f <= x.end + 8);
  if (!s) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 110, display: "flex", alignItems: "center", justifyContent: "center", background: `linear-gradient(180deg, transparent, ${C.canvas} 55%)` }}>
      <div style={{ fontFamily: sans, fontSize: 30, fontWeight: 500, color: C.fg, letterSpacing: "-0.01em", marginTop: 26 }}>{s.text}</div>
    </div>
  );
};
