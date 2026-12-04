// src/lib/inAppBrowser/reopenMark.ts
// 開き直しの印: LINE の中のブラウザから通常のブラウザで開き直す時に URL に付ける問い合わせ(openExternalBrowser=1)。
// 通常のブラウザに移った後は要らないので、戻ったページで消す(D64 (2))。消すのは呼び手(history.replaceState など)

/** LINE が通常のブラウザで開き直す印の問い合わせの名前 */
export const REOPEN_PARAM = "openExternalBrowser";

/** url に開き直しの印を付けた URL(既にあれば 1 に揃える) */
export function withReopenMark(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set(REOPEN_PARAM, "1");
  return parsed.toString();
}

/** url から開き直しの印を除いた URL。印が無ければ null(何もしなくてよい) */
export function stripReopenMark(url: string): string | null {
  const parsed = new URL(url);
  if (!parsed.searchParams.has(REOPEN_PARAM)) return null;
  parsed.searchParams.delete(REOPEN_PARAM);
  return parsed.toString();
}
