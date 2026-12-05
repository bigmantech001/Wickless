import type { Metadata } from "next";
import { BlinkPage } from "../../components/BlinkPage";
import { Footer, TopNav } from "../../components/LandingPage";

export const metadata: Metadata = {
  title: "Blink · Wickless",
  description: "Open a SOL band position from any Blink client: a Solana Action for Wickless.",
};

export default function Blink() {
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <TopNav />
      <BlinkPage />
      <Footer />
    </div>
  );
}
