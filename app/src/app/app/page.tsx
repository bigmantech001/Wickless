import type { Metadata } from "next";
import React, { Suspense } from "react";
import { WicklessApp } from "../../components/WicklessApp";
import { SolanaWalletProvider } from "../../components/SolanaWalletProvider";

export const metadata: Metadata = {
  title: "App · Wickless",
  description: "Trade band positions, provide liquidity and replay a wick on chain.",
};

export default function AppPage() {
  return (
    <SolanaWalletProvider>
      <h1 className="sr-only">Wickless app</h1>
      <Suspense
        fallback={<div className="flex min-h-screen items-center justify-center text-[13px] text-fg-3">Loading</div>}
      >
        <WicklessApp />
      </Suspense>
    </SolanaWalletProvider>
  );
}
