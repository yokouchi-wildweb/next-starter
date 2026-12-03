// src/domains/core/auth/plugs/expiryRules/verificationLinksPrune.ts
// 増設点 expiryRules の項目: 期限 expires_at を過ぎた確かめのリンク(auth_verification_links)を消す。使った行も期限まで残し、期限で消す
// (期限までは「使った」と答えるため)。宛先のメールを持つので個人情報の削除(pii: true)

import type { ExpiryRule } from "@/lib/cron/points";

export const rule: ExpiryRule = {
  table: "auth_verification_links",
  key: "id",
  rule: { kind: "expiresAt", column: "expires_at" },
  pii: true,
};
