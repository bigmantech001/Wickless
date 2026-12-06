import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { RequestError, describeError } from "./errors";
import { net, networkFromCookies, publicRpcUrl, redactKeys, runOnNetwork } from "./network";

export type JsonBody = Record<string, unknown>;

export async function readJson(req: Request): Promise<JsonBody> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as JsonBody) : {};
  } catch {
    return {};
  }
}

/** Optional connected-wallet address. Absent means the server's demo trader (off mainnet only). */
export function parseWallet(value: unknown): PublicKey | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new RequestError("wallet must be a base58 public key");
  let key: PublicKey;
  try {
    key = new PublicKey(value);
  } catch {
    throw new RequestError("wallet is not a valid Solana public key");
  }
  if (!PublicKey.isOnCurve(key.toBytes())) {
    throw new RequestError("wallet must be a wallet address, not a program-derived address");
  }
  return key;
}

export function parseSymbol(value: unknown): string {
  const symbol = typeof value === "string" ? value.trim() : "";
  if (!/^[A-Z0-9-]{1,16}$/.test(symbol)) {
    throw new RequestError("symbol must be a market symbol such as SOL-PERP");
  }
  return symbol;
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return Number.NaN;
}

export function parsePositive(value: unknown, name: string, max?: number): number {
  const n = toNumber(value);
  if (!Number.isFinite(n) || n <= 0) throw new RequestError(`${name} must be a positive number`);
  if (max !== undefined && n > max) throw new RequestError(`${name} must be at most ${max}`);
  return n;
}

export function parseOptionalPositive(
  value: unknown,
  name: string,
  fallback: number,
  max?: number
): number {
  if (value === undefined || value === null || value === "") return fallback;
  return parsePositive(value, name, max);
}

export function parseInteger(value: unknown, name: string): number {
  const n = toNumber(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new RequestError(`${name} must be a non-negative integer`);
  return n;
}

export function parseBoolean(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new RequestError(`${name} must be true or false`);
  return value;
}

/**
 * Runs a route body on the visitor's chosen network (their cookie), returning `{ ok: true, ...result }`
 * or `{ ok: false, error }` with a fitting status.
 */
export async function respond(run: () => Promise<object>) {
  return runOnNetwork(await networkFromCookies(), async () => {
    try {
      return NextResponse.json({ ok: true, ...(await run()) });
    } catch (err) {
      const status = err instanceof RequestError ? err.status : 500;
      if (status >= 500) console.error(`Wickless API error (${net().cluster}):`, redactKeys(String(err)));
      return NextResponse.json({ ok: false, error: redactKeys(describeError(err, publicRpcUrl())) }, { status });
    }
  });
}
