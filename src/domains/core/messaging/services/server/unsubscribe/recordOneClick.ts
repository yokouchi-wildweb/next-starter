// src/domains/core/messaging/services/server/unsubscribe/recordOneClick.ts
//
// ワンクリックの配信停止を 1 回で記録する(何度届いても同じ結果)。
// - user:<id> → message_preferences {user_id, category, channel, source "one_click"}(既にあれば何もしない。利用者が消えていれば何もしない)
// - addr:<hash> → message_suppressions {channel, address_hash, reason one_click, scope = category, source "one_click"}
// - 宣伝のメール(種別の性質 consentRequired × 送信チャンネルの性質 promotionConsent、D229)の user:<id> → 好みの行は書かず、
//   宣伝のメールの同意の取り下げ(surface "unsubscribe"、source = 入口: ヘッダの 1 押し one_click / 確認のページ unsubscribe_page、
//   送信 = トークンの d)。門 messagingPromotionEmail は見ない(閉でも送ったメールから来る)。同意が無ければ何もしない
// - どちらにも source_message_key / source_dispatch_id(トークンの mk / d、前に作ったトークンは null)。既にある行は書き換えない(最初の停止の出どころが残る)

import type { UnsubscribeTokenPayload } from "./token";

export type OneClickStore = {
  /** 好みの行を足す(既にあれば何もしない)。利用者がいなければ false */
  addPreference: (values: { userId: string; category: string; channel: string; source: string } & OneClickOrigin) => Promise<boolean>;
  addSuppression: (values: { channel: string; addressHash: string; scope: string; source: string } & OneClickOrigin) => Promise<void>;
  /** 宣伝のメールの停止か(カテゴリーの種別 × 送信チャンネル。送る時の判定と同じ性質) */
  isPromotionEmail: (category: string, channel: string) => boolean;
  /** 宣伝のメールの同意を取り下げる(同意が無ければ書かず false) */
  withdrawPromotion: (values: { userId: string; source: UnsubscribeVia; dispatchId: string | null }) => Promise<boolean>;
};

/** 停止の入口: one_click = メールソフトのヘッダの 1 押し / unsubscribe_page = 確認のページのボタン */
export type UnsubscribeVia = "one_click" | "unsubscribe_page";

/** 取り下げの画面の鍵(履歴の surface) */
export const UNSUBSCRIBE_SURFACE = "unsubscribe";

/** 停止を結ぶ連絡・送信(無い = null) */
export type OneClickOrigin = { sourceMessageKey: string | null; sourceDispatchId: string | null };

export type OneClickResult = { recorded: "preference" | "suppression" | "promotion_consent" | "none" };

export const ONE_CLICK_SOURCE = "one_click";

export async function recordOneClickUnsubscribe(
  store: OneClickStore,
  payload: UnsubscribeTokenPayload,
  via: UnsubscribeVia = "one_click",
): Promise<OneClickResult> {
  const [kind, id] = payload.recipientKey.split(":");
  const origin: OneClickOrigin = {
    sourceMessageKey: payload.messageKey ?? null,
    sourceDispatchId: payload.dispatchId ?? null,
  };
  if (kind === "user" && store.isPromotionEmail(payload.category, payload.channel)) {
    const withdrawn = await store.withdrawPromotion({ userId: id, source: via, dispatchId: origin.sourceDispatchId });
    return { recorded: withdrawn ? "promotion_consent" : "none" };
  }
  if (kind === "user") {
    const added = await store.addPreference({
      userId: id,
      category: payload.category,
      channel: payload.channel,
      source: ONE_CLICK_SOURCE,
      ...origin,
    });
    return { recorded: added ? "preference" : "none" };
  }
  await store.addSuppression({
    channel: payload.channel,
    addressHash: payload.addressHash ?? id,
    scope: payload.category,
    source: ONE_CLICK_SOURCE,
    ...origin,
  });
  return { recorded: "suppression" };
}
