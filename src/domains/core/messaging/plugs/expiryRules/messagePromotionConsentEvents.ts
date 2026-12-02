// src/domains/core/messaging/plugs/expiryRules/messagePromotionConsentEvents.ts
// 増設点 expiryRules の項目: 宣伝のメールの同意の履歴(message_promotion_consent_events)を、退会・削除の後の残す日
// (retain_until、userLifecycle の項目 messagingPromotionConsent が付ける)が過ぎたら消す。個人情報の削除(fork の上書きで止められない)
// 残す日の無い行(アカウントがある間)は消さない。部分索引 idx_message_promotion_consent_events_retain が引く

import type { ExpiryRule } from "@/lib/cron/points";

export const rule: ExpiryRule = {
  table: "message_promotion_consent_events",
  key: "id",
  rule: { kind: "expiresAt", column: "retain_until" },
  pii: true,
};
