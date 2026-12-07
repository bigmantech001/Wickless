"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
 * Telegram Mini App support. Telegram's in-app browser has no wallet extension and cannot hold a
 * wallet session, so trades from inside Telegram are handed to the Solflare app: its "browse"
 * deeplink opens the same page, ticket included, in Solflare's own browser, where the wallet
 * connects and signs as it does in any wallet browser.
 */

interface TelegramWebApp {
  ready(): void;
  expand(): void;
  openLink(url: string, options?: { try_instant_view?: boolean }): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const FLAG = "wickless:telegram";
const SDK = "https://telegram.org/js/telegram-web-app.js";
const BACKGROUND = "#05070c";

/** True inside a Telegram Mini App: Telegram adds tgWebApp… to the first URL; later navigation keeps a session flag. */
function inTelegram(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (/tgWebApp(Data|Platform|Version)=/.test(window.location.hash)) {
      sessionStorage.setItem(FLAG, "1");
      return true;
    }
    return sessionStorage.getItem(FLAG) === "1";
  } catch {
    return false;
  }
}

const noSubscribe = () => () => {};

export function useTelegram(): boolean {
  const telegram = useSyncExternalStore(noSubscribe, inTelegram, () => false);
  useEffect(() => {
    if (!telegram || window.Telegram?.WebApp || document.querySelector(`script[src="${SDK}"]`)) return;
    const script = document.createElement("script");
    script.src = SDK;
    script.async = true;
    script.onload = () => {
      const app = window.Telegram?.WebApp;
      if (!app) return;
      app.ready();
      app.expand();
      app.setHeaderColor?.(BACKGROUND);
      app.setBackgroundColor?.(BACKGROUND);
    };
    document.head.appendChild(script);
  }, [telegram]);
  return telegram;
}

/** Opens `url` inside the Solflare app's browser. */
export function solflareBrowseUrl(url: string): string {
  return `https://solflare.com/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`;
}

/** Leaves Telegram for an outside link (a wallet app); a plain new tab elsewhere. */
export function openOutside(url: string) {
  const app = window.Telegram?.WebApp;
  if (app?.openLink) app.openLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

/** The current page without Telegram's launch data, for handing to a wallet browser. */
export function shareableUrl(params?: Record<string, string>): string {
  const url = new URL(window.location.href);
  url.hash = "";
  if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}
