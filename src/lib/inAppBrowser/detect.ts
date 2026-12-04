// src/lib/inAppBrowser/detect.ts
// アプリ内ブラウザ(埋め込みの webview)の見分けと、通常のブラウザで開き直す手段(D64 (2))。
// 名乗りの文字列(User-Agent)だけで決める純粋な関数。見分けは案内のためだけで、許す・断るの判断には使わない(名乗りは偽れる)

import { withReopenMark } from "./reopenMark";

/** どのアプリの中か。null = アプリ内ブラウザでない(普通のブラウザ) */
export type InAppBrowserApp = "line" | "instagram" | "facebook" | "x" | "other";

export type InAppBrowserOs = "ios" | "android" | "other";

/**
 * 通常のブラウザで開き直す手段
 * - url: この URL へ移ればアプリが通常のブラウザで開く(LINE の openExternalBrowser=1)
 * - intent: Android の intent:// の URL(既定のブラウザで開く)
 * - text: 移る手段が無い(iPhone ほか)。画面が文で手順を案内し、value の URL を写してもらう
 */
export type InAppBrowserReopen =
  | { kind: "url"; value: string }
  | { kind: "intent"; value: string }
  | { kind: "text"; value: string };

export type InAppBrowserDetection = {
  app: InAppBrowserApp | null;
  os: InAppBrowserOs;
  /** app が null の時は null */
  reopen: InAppBrowserReopen | null;
};

const APP_PATTERNS: readonly { app: Exclude<InAppBrowserApp, "other">; pattern: RegExp }[] = [
  { app: "line", pattern: /\bLine\/\d/i },
  { app: "instagram", pattern: /\bInstagram\b/i },
  { app: "facebook", pattern: /\bFBAN\/|\bFBAV\/|\bFB_IAB\b|\bFBIOS\b/ },
  { app: "x", pattern: /\bTwitter(?:Android)?\b/i },
];

const osOf = (ua: string): InAppBrowserOs => {
  if (/\b(iPhone|iPad|iPod)\b/.test(ua)) return "ios";
  if (/\bAndroid\b/.test(ua)) return "android";
  return "other";
};

/** 名前の分からないアプリ内ブラウザ: Android の WebView(; wv))・iOS の WKWebView(Safari の印が無い) */
const isUnknownWebView = (ua: string, os: InAppBrowserOs): boolean => {
  if (os === "android") return /;\s*wv\)/.test(ua);
  if (os === "ios") return /AppleWebKit/.test(ua) && !/\bSafari\//.test(ua) && !/\b(CriOS|FxiOS|EdgiOS)\//.test(ua);
  return false;
};

const appOf = (ua: string, os: InAppBrowserOs): InAppBrowserApp | null => {
  for (const { app, pattern } of APP_PATTERNS) {
    if (pattern.test(ua)) return app;
  }
  return isUnknownWebView(ua, os) ? "other" : null;
};

/** Android の intent:// の URL(scheme https を既定のブラウザで開く)。# の後ろは intent の指定が使うので、ページの # は落とす */
const toIntentUrl = (url: string): string => {
  const parsed = new URL(url);
  return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=https;end`;
};

/**
 * ua(User-Agent)からアプリ内ブラウザを見分け、url(開き直すページ)を通常のブラウザで開く手段を返す
 * - LINE の中 = url(openExternalBrowser=1 を付けた URL、OS を問わない)
 * - ほかのアプリの中の Android = intent / iPhone ほか = text(value = url)
 */
export function detectInAppBrowser(ua: string, { url }: { url: string }): InAppBrowserDetection {
  const os = osOf(ua);
  const app = appOf(ua, os);
  if (app === null) return { app, os, reopen: null };
  if (app === "line") return { app, os, reopen: { kind: "url", value: withReopenMark(url) } };
  if (os === "android") return { app, os, reopen: { kind: "intent", value: toIntentUrl(url) } };
  return { app, os, reopen: { kind: "text", value: url } };
}
