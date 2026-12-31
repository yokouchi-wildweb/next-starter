// src/domains/core/phoneVerification/plugs/expiryRules/phoneVerificationCodesPrune.ts
// 増設点 expiryRules の項目: 期限 expires_at を過ぎた確認コード(phone_verification_codes)を消す。使った行・終わった行も期限で消える。
// 利用者と、番号の鍵つきの hash を持つので個人情報の削除(pii: true)

import type { ExpiryRule } from "@/lib/cron/points";

export const rule: ExpiryRule = {
  table: "phone_verification_codes",
  key: "id",
  rule: { kind: "expiresAt", column: "expires_at" },
  pii: true,
};
