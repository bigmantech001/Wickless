import { ImageResponse } from "next/og";
import { LogoMark, ogBackground, ogFonts } from "../../../../../lib/og";

/** Blink card image (1:1): artwork plus the title, drawn in the app's palette. */
export async function GET() {
  const W = 800;
  const [src, fonts] = await Promise.all([ogBackground("blink-bg.jpg"), ogFonts()]);
  return new ImageResponse(
    (
      <div style={{ width: W, height: W, display: "flex", position: "relative", background: "#070a11", color: "#eef0f4", fontFamily: "Inter" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={W} height={W} alt="" style={{ position: "absolute", left: 0, top: 0 }} />

        <div style={{ position: "absolute", left: 48, right: 48, top: 44, display: "flex", alignItems: "center", gap: 14 }}>
          <LogoMark size={40} />
          <div style={{ display: "flex", fontSize: 28, fontWeight: 800, letterSpacing: -1 }}>Wickless</div>
          <div
            style={{
              display: "flex",
              marginLeft: "auto",
              fontFamily: "JetBrains Mono",
              fontSize: 16,
              color: "#ffb224",
              border: "1px solid #5c4310",
              background: "rgba(7,10,17,0.8)",
              padding: "6px 12px",
              letterSpacing: 2,
            }}
          >
            SOL-PERP
          </div>
        </div>

        <div style={{ position: "absolute", left: 48, right: 48, bottom: 48, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 16, color: "#ffb224", letterSpacing: 3 }}>BAND · NOT A LIQUIDATION PRICE</div>
          <div style={{ display: "flex", fontSize: 66, fontWeight: 800, letterSpacing: -2.5, marginTop: 12 }}>
            Survive the&nbsp;<span style={{ color: "#ffb224" }}>wick.</span>
          </div>
          <div style={{ display: "flex", fontSize: 22, fontWeight: 500, color: "#8b94a7", marginTop: 8 }}>
            Size fades through your band and comes back if price does.
          </div>
        </div>
      </div>
    ),
    { width: W, height: W, fonts }
  );
}
