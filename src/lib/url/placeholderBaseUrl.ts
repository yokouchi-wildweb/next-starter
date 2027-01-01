// src/lib/url/placeholderBaseUrl.ts
//
// ベース URL が見本(https://example.com)のままかの見分け。getAppBaseUrl(投げる)と pnpm ops setup status(未設定と出す)が同じ物を読む。

import { PLACEHOLDER_BASE_URL, urlConfig } from "./config";

/** 見本の URL か(前後の空白と末尾の / は見ない) */
export function isPlaceholderBaseUrl(url: string): boolean {
  return url.trim().replace(/\/+$/, "") === PLACEHOLDER_BASE_URL;
}

/** 設定の baseUrl(APP_BASE_URL の無い本番が落ちる先。上流の上書きは business.url)が見本のままか */
export function isFallbackBaseUrlPlaceholder(): boolean {
  return isPlaceholderBaseUrl(urlConfig.baseUrl);
}
