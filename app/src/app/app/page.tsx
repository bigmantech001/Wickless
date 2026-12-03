import React, { Suspense } from "react";
import { WicklessApp } from "../../components/WicklessApp";
import { SolanaWalletProvider } from "../../components/SolanaWalletProvider";

export default function AppTerminalPage() {
  return (
    <SolanaWalletProvider>
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#07090d] flex items-center justify-center font-mono text-sm text-slate-400">
            Loading Wickless Band Terminal...
          </div>
        }
      >
        <WicklessApp />
      </Suspense>
    </SolanaWalletProvider>
  );
}
