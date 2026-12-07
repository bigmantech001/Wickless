"use client";

import { useCallback } from "react";
import { useWallet, type Wallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import { base64ToBytes, bytesToBase64, postJson } from "../lib/client";
import type { ActionResponse } from "../lib/types";
import { describeAction, setSigning, signingCluster, walletNetworkName } from "../lib/signing";

const STANDARD_CHAINS: Record<string, string> = {
  devnet: "solana:devnet",
  "mainnet-beta": "solana:mainnet",
  testnet: "solana:testnet",
  localnet: "solana:localnet",
};

/**
 * Signs through the wallet's Wallet Standard feature and names the chain the transaction is for.
 * The plain adapter call names no chain, so a wallet left on mainnet checks a devnet transaction
 * against mainnet and may block it. Returns null when the wallet has no such feature; the caller
 * then falls back to the adapter.
 */
async function signWithChain(adapter: Wallet | null, address: string | null, tx: Transaction, cluster: string | null): Promise<Uint8Array | null> {
  const chain = cluster ? STANDARD_CHAINS[cluster] : undefined;
  if (!chain || !address || !adapter) return null;
  const std = adapter.adapter as unknown as {
    standard?: boolean;
    wallet?: {
      accounts: readonly { address: string; chains: readonly string[]; features: readonly string[] }[];
      features: Record<string, { signTransaction?: (...inputs: object[]) => Promise<{ signedTransaction: Uint8Array }[]> } | undefined>;
    };
  };
  const feature = std.standard ? std.wallet?.features["solana:signTransaction"] : undefined;
  const account = std.wallet?.accounts.find((a) => a.address === address);
  if (!feature?.signTransaction || !account) return null;
  if (!account.chains.includes(chain) || !account.features.includes("solana:signTransaction")) return null;
  const [out] = await feature.signTransaction({
    account,
    chain,
    transaction: new Uint8Array(tx.serialize({ requireAllSignatures: false, verifySignatures: false })),
  });
  return out.signedTransaction;
}

/** EIP-1193 style "user rejected" code that Phantom and others attach to a declined request. */
const USER_REJECTED = 4001;

function errorCode(err: unknown): number | undefined {
  const e = err as { code?: unknown; error?: { code?: unknown } } | null;
  const code = e?.code ?? e?.error?.code;
  return typeof code === "number" ? code : undefined;
}

/**
 * A request the user declined says so ("Transaction cancelled", "User rejected the request", code
 * 4001) and needs no advice. Anything else, including the bare "Cancelled" Solflare returns when it
 * blocks a request it checked against the wrong network, gets the network hint.
 */
function signFailure(err: unknown, walletName: string | null, cluster: string | null): string {
  const raw = err instanceof Error && err.message ? err.message : "The wallet did not sign";
  const name = walletName ?? "your wallet";
  if (errorCode(err) === USER_REJECTED || /user rejected|rejected the request|transaction cancelled|declined/i.test(raw)) {
    return `You cancelled it in ${name}. Nothing was sent.`;
  }
  const network = walletNetworkName(cluster);
  if (!network) return raw;
  return `${raw}. Wickless is on ${network}: if ${name} showed a warning or blocked this, set its network to ${network} (Settings → General → Network) and try again.`;
}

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
      const cluster = signingCluster();
      try {
        setSigning({ stage: "sign", action, wallet: walletName, cluster });
        const tx = Transaction.from(base64ToBytes(data.transaction));
        let signedBytes: Uint8Array;
        try {
          signedBytes = (await signWithChain(adapter, wallet, tx, cluster)) ?? (await signTransaction(tx)).serialize();
        } catch (err) {
          throw new Error(signFailure(err, walletName, cluster));
        }
        setSigning({ stage: "submit", action, wallet: walletName, cluster });
        const { signature } = await postJson<{ signature: string }>("/api/submit", {
          transaction: bytesToBase64(signedBytes),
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
