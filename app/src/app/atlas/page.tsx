import type { Metadata } from "next";
import Image from "next/image";
import { AtlasView } from "../../components/atlas/AtlasView";
import { Footer, TopNav } from "../../components/LandingPage";

export const metadata: Metadata = {
  title: "Wick Atlas · Wickless",
  description: "SOL's biggest crashes and squeezes since 2023, replayed minute by minute against a standard perp and a Wickless band.",
};

export default function AtlasPage() {
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <TopNav />
      <div
        className="pointer-events-none absolute inset-x-0 top-16 h-[560px] [mask-image:linear-gradient(180deg,#000_55%,transparent),linear-gradient(90deg,transparent_15%,#000_55%)] [mask-composite:intersect]"
        aria-hidden
      >
        <Image src="/images/wickless-atlas.webp" alt="" fill priority sizes="100vw" className="object-cover object-right" />
      </div>
      <div className="relative">
        <AtlasView />
      </div>
      <Footer />
    </div>
  );
}
