// src/domains/core/auth/plugs/expiryRules/registrationTicketsPrune.ts
// 増設点 expiryRules の項目: 期限 expires_at を過ぎた登録の券(auth_registration_tickets)を消す。使った券は使った時に消える。
// メール・外部の身元の受け取った情報を持つので個人情報の削除(pii: true)

import type { ExpiryRule } from "@/lib/cron/points";

export const rule: ExpiryRule = {
  table: "auth_registration_tickets",
  key: "id",
  rule: { kind: "expiresAt", column: "expires_at" },
  pii: true,
};
