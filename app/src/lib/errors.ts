import { AnchorError } from "@coral-xyz/anchor";

/** An error caused by the request (bad input, failed simulation); its message is safe to show users. */
export class RequestError extends Error {
  constructor(
    message: string,
    public readonly status = 400
  ) {
    super(message);
    this.name = "RequestError";
  }
}

const ANCHOR_LOG = /Error Code: (\w+)\. Error Number: \d+\. Error Message: (.+?)\.?$/;

/** Turns simulation/transaction logs into a one-line reason, if they contain a recognisable failure. */
export function reasonFromLogs(lines: readonly string[] | null | undefined): string | null {
  if (!lines) return null;
  for (const line of lines) {
    const m = line.match(ANCHOR_LOG);
    if (m) return m[2];
  }
  const joined = lines.join("\n");
  if (/insufficient funds/i.test(joined)) {
    return "Insufficient USDC balance — use the faucet to top up";
  }
  if (/insufficient lamports/i.test(joined)) {
    return "Not enough SOL for rent and fees — use the faucet to top up";
  }
  return null;
}

export function describeError(err: unknown, rpcUrl?: string): string {
  if (err instanceof RequestError) return err.message;
  if (err instanceof AnchorError) return err.error.errorMessage;

  const withLogs = err as { logs?: string[]; transactionLogs?: string[] } | null;
  const fromLogs =
    reasonFromLogs(withLogs?.logs) ?? reasonFromLogs(withLogs?.transactionLogs);
  if (fromLogs) return fromLogs;

  const msg = err instanceof Error ? err.message : String(err);
  const fromMsg = reasonFromLogs(msg.split("\n"));
  if (fromMsg) return fromMsg;
  if (/fetch failed|ECONNREFUSED|failed to get/i.test(msg)) {
    return `Solana RPC unreachable${rpcUrl ? ` at ${rpcUrl}` : ""}`;
  }
  if (/AccountNotFound|no record of a prior credit/i.test(msg)) {
    return "This account has no SOL yet — use the faucet to fund it";
  }
  return msg.split("\n")[0].slice(0, 300);
}
