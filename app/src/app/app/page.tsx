import React, { Suspense } from "react";
import { WicklessApp } from "../../components/WicklessApp";
import { SolanaWalletProvider } from "../../components/SolanaWalletProvider";

export default function AppPage() {
  return (
    <SolanaWalletProvider>
      <Suspense
        fallback={<div className="flex min-h-screen items-center justify-center text-[13px] text-fg-3">Loading</div>}
      >
        <WicklessApp />
      </Suspense>
    </SolanaWalletProvider>
  );
}
