"use client";

import React from "react";
import { useSigning, walletNetworkName } from "../lib/signing";
import { LogoMark, Spinner, cx } from "./ui";

/** Shown while the connected wallet is asked to sign, then while the transaction confirms. */
export function SigningOverlay() {
  const s = useSigning();
  if (!s) return null;
  const steps = [
    { id: "sign", label: "Approve in wallet" },
    { id: "submit", label: "Confirming on Solana" },
  ] as const;
  const at = steps.findIndex((x) => x.id === s.stage);
  const network = walletNetworkName(s.cluster);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(3,5,10,0.78)] p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-live="polite">
      <div data-label={s.stage === "sign" ? "signature request" : "submitting"} className="frame frame-signal w-full max-w-[400px] p-6">
        <div className="flex items-center gap-3">
          <LogoMark className="h-8 w-8" />
          <div>
            <div className="text-[16px] font-bold text-fg">{s.action}</div>
            <div className="mt-0.5 font-mono text-[11px] text-fg-3">{s.wallet ? `via ${s.wallet}` : "via your wallet"}</div>
          </div>
        </div>
        <ol className="mt-6 space-y-2.5">
          {steps.map((step, i) => (
            <li
              key={step.id}
              className={cx(
                "flex items-center gap-3 border px-3 py-2.5 font-mono text-[12px]",
                i === at ? "border-band bg-band-soft text-band" : i < at ? "border-line text-up" : "border-line text-fg-3"
              )}
            >
              <span className="w-5 text-center">{i < at ? "OK" : i === at ? <Spinner /> : `0${i + 1}`}</span>
              {step.label}
            </li>
          ))}
        </ol>
        {network && s.stage === "sign" && (
          <div className="mt-5 border border-band-dim bg-band-soft px-3 py-2.5 text-[12.5px] leading-relaxed text-fg">
            <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-band">Network check</span>
            <p className="mt-1">
              Wickless is on <b className="font-semibold">{network}</b>. {s.wallet ?? "Your wallet"} must be on {network} too. If it shows a scam
              or simulation warning, it is on another network: close it, set Settings → General → Network → {network}, and try again.
            </p>
          </div>
        )}
        <p className="mt-5 text-[12.5px] leading-relaxed text-fg-2">
          {s.stage === "sign"
            ? "Check the request in your wallet window. It's a Wickless transaction; nothing moves until you approve."
            : "Signed. Waiting for the cluster to confirm the transaction."}
        </p>
      </div>
    </div>
  );
}
