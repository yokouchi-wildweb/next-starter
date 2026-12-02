// src/domains/core/messaging/services/server/unsubscribe/index.ts
//
// ワンクリックの配信停止(トークン・記録・確認のページの中身)。受け口 /api/messaging/unsubscribe・確認のページ /unsubscribe の loader・
// 送る口(停止の URL)が読む。

import { recordOneClickUnsubscribe, type OneClickResult, type UnsubscribeVia } from "./recordOneClick";
import { drizzleOneClickStore } from "./store";
import type { UnsubscribeTokenPayload } from "./token";

/** ワンクリックの停止を記録する(何度届いても同じ結果)。via = 入口(既定 = ヘッダの 1 押し) */
export function recordUnsubscribe(payload: UnsubscribeTokenPayload, via?: UnsubscribeVia): Promise<OneClickResult> {
  return recordOneClickUnsubscribe(drizzleOneClickStore, payload, via);
}

/** POST の ?via= の値 → 入口(page = 確認のページのボタン、それ以外・無し = ヘッダの 1 押し) */
export function unsubscribeViaOf(value: string | null): UnsubscribeVia {
  return value === UNSUBSCRIBE_VIA_PAGE ? "unsubscribe_page" : "one_click";
}

/** 確認のページのボタンが POST に付ける ?via= の値 */
export const UNSUBSCRIBE_VIA_PAGE = "page";
export const UNSUBSCRIBE_VIA_PARAM = "via";

export {
  UNSUBSCRIBE_PAGE_PATH,
  UNSUBSCRIBE_PATH,
  UNSUBSCRIBE_SECRET_ENV,
  UNSUBSCRIBE_TOKEN_PARAM,
  buildUnsubscribePageUrl,
  buildUnsubscribeUrl,
  unsubscribePageUrlOf,
  unsubscribePageUrlForToken,
  isUnsubscribeConfigured,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  type UnsubscribeTokenPayload,
} from "./token";
export {
  recordOneClickUnsubscribe,
  UNSUBSCRIBE_SURFACE,
  type OneClickResult,
  type OneClickStore,
  type UnsubscribeVia,
} from "./recordOneClick";
export { describeUnsubscribeToken, describeUnsubscribeTokenWith, type UnsubscribeTokenDescription } from "./describe";
