import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Shared assets for generated social images (next/og). Files live in app/assets. */
const asset = (p: string) => readFile(join(process.cwd(), "assets", p));

export async function ogFonts() {
  const [bold, medium, mono] = await Promise.all([
    asset("fonts/Inter-ExtraBold.ttf"),
    asset("fonts/Inter-Medium.ttf"),
    asset("fonts/JetBrainsMono-SemiBold.ttf"),
  ]);
  return [
    { name: "Inter", data: bold, weight: 800 as const, style: "normal" as const },
    { name: "Inter", data: medium, weight: 500 as const, style: "normal" as const },
    { name: "JetBrains Mono", data: mono, weight: 600 as const, style: "normal" as const },
  ];
}

export async function ogBackground(file: string) {
  return `data:image/jpeg;base64,${(await asset(file)).toString("base64")}`;
}

export function LogoMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <rect x="0.5" y="0.5" width="23" height="23" fill="#070a11" stroke="#5c4310" />
      <rect x="11.25" y="3" width="1.5" height="4" fill="#eef0f4" />
      <rect x="7.5" y="7" width="9" height="9" fill="#eef0f4" />
      <rect x="4" y="18" width="16" height="2" fill="#ffb224" />
    </svg>
  );
}

/** The 1200×630 share card used for Open Graph and X. */
export async function shareCard() {
  const src = await ogBackground("og-bg.jpg");
  return {
    fonts: await ogFonts(),
    node: (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#070a11", color: "#eef0f4", fontFamily: "Inter" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={1200} height={630} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 1200,
            height: 630,
            display: "flex",
            backgroundImage: "linear-gradient(90deg, #070a11 0%, rgba(7,10,17,0.92) 38%, rgba(7,10,17,0) 66%)",
          }}
        />

        <div style={{ position: "absolute", left: 64, top: 56, display: "flex", alignItems: "center", gap: 16 }}>
          <LogoMark size={44} />
          <div style={{ display: "flex", fontSize: 30, fontWeight: 800, letterSpacing: -1 }}>Wickless</div>
          <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 15, color: "#586276", letterSpacing: 3, marginLeft: 10 }}>
            PERPS ON SOLANA
          </div>
        </div>

        <div style={{ position: "absolute", left: 64, bottom: 62, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 16, color: "#ffb224", letterSpacing: 3 }}>NO LIQUIDATION CLIFF</div>
          <div style={{ display: "flex", fontSize: 72, fontWeight: 800, letterSpacing: -3, lineHeight: 1, marginTop: 18 }}>Same wick.</div>
          <div style={{ display: "flex", fontSize: 72, fontWeight: 800, letterSpacing: -3, lineHeight: 1, color: "#ffb224", marginTop: 4 }}>
            Different ending.
          </div>
          <div style={{ display: "flex", fontSize: 23, fontWeight: 500, color: "#8b94a7", marginTop: 20 }}>
            A price band you choose replaces the liquidation price.
          </div>
        </div>
      </div>
    ),
  };
}
