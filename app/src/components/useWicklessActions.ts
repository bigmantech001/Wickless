"use client";

import { useCallback } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import { base64ToBytes, bytesToBase64, postJson } from "../lib/client";
import type { ActionResponse } from "../lib/types";
import { describeAction, setSigning } from "../lib/signing";

export type SendAction = <T extends object>(path: string, body: object) => Promise<ActionResponse<T> & { signature: string }>;

/**
 * Runs a trade/LP action for whoever is trading: the connected wallet if there is one,
 * otherwise the server's demo trader (never on mainnet). Wallet transactions come back
 * unsigned, are signed in the wallet, then relayed through /api/submit.
 */
export function useWicklessActions() {
  const { publicKey, connected, signTransaction, wallet: adapter } = useWallet();
  const { setVisible } = useWalletModal();
  const wallet = connected && publicKey ? publicKey.toBase58() : null;

  const send = useCallback<SendAction>(
    async <T extends object>(path: string, body: object) => {
      const data = await postJson<ActionResponse<T>>(path, { ...body, wallet: wallet ?? undefined });
      if (!data.transaction) {
        if (!data.signature) throw new Error("The server did not return a transaction signature");
        return data as ActionResponse<T> & { signature: string };
      }
      if (!signTransaction) throw new Error("The connected wallet cannot sign transactions");
      const action = describeAction(path);
      const walletName = adapter?.adapter.name ?? null;
      try {
        setSigning({ stage: "sign", action, wallet: walletName });
        const signed = await signTransaction(Transaction.from(base64ToBytes(data.transaction)));
        setSigning({ stage: "submit", action, wallet: walletName });
        const { signature } = await postJson<{ signature: string }>("/api/submit", {
          transaction: bytesToBase64(signed.serialize()),
        });
        return { ...data, signature };
      } finally {
        setSigning(null);
      }
    },
    [wallet, signTransaction, adapter]
  );

  const connect = useCallback(() => setVisible(true), [setVisible]);

  return { wallet, walletName: adapter?.adapter.name ?? null, send, connect };
}
