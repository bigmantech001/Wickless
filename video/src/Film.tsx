import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from "remotion";
import { Atlas, Close, Honest, Idea, Open, Product, Proof, Solana, Why } from "./scenes";
import { C } from "./theme";
import { T, scene } from "./timing";
import { Captions, clamp } from "./ui";

const SCENES: Record<string, React.FC> = { open: Open, why: Why, idea: Idea, proof: Proof, product: Product, atlas: Atlas, solana: Solana, honest: Honest, close: Close };

// The music sits under the voice and comes up in the gaps.
const LINES = T.scenes.flatMap((s) => s.lines.map((l) => [l.startFrame, l.words[l.words.length - 1].end] as const));
const DUCK = Array.from({ length: T.totalFrames + 1 }, (_, f) => Math.max(0, ...LINES.map(([a, b]) => interpolate(f, [a - 10, a, b, b + 16], [0, 1, 1, 0], clamp))));
const musicVolume = (f: number) =>
  (0.5 - 0.34 * DUCK[Math.min(T.totalFrames, Math.max(0, f))]) * interpolate(f, [0, 15], [0, 1], clamp) * interpolate(f, [T.totalFrames - 45, T.totalFrames], [1, 0], clamp);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: C.canvas }}>
    {T.scenes.map((s) => {
      const S = SCENES[s.id];
      return (
        <Sequence key={s.id} from={s.from} durationInFrames={s.durationInFrames} name={s.id}>
          <S />
        </Sequence>
      );
    })}
    <Captions until={scene("close").from} />
    <Audio src={staticFile("audio/music.mp3")} volume={musicVolume} />
    {T.scenes.flatMap((s) => s.lines).map((l, i) => (
      <Sequence key={i} from={l.startFrame} durationInFrames={l.durationFrames} name={`vo ${l.text.slice(0, 20)}`}>
        <Audio src={staticFile(l.file)} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
