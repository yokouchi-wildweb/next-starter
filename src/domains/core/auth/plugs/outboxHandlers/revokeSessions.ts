// src/domains/core/auth/plugs/outboxHandlers/revokeSessions.ts
// 送り箱の処理 auth.revokeSessions: 利用者が banned / security_locked / withdrawn になった時とパスワードの変更の後に、提供元の側のログイン(リフレッシュトークン)を失効させる(D58 (2))。
// アプリのセッションは積んだのと同じ取引で境界時刻を書いて切れている。ここは提供元の側(Firestore などの直のアクセス)の分。
// 在らないアカウントは口の実装が成功として扱う = 何度届いても同じ。未設定は投げたまま(送り箱が保留する)

import { z } from "zod";

import { getAuthOperations } from "@/domains/core/auth/services/server/authPort";
import type { OutboxHandler } from "@/domains/core/outbox/points";

export type RevokeSessionsPayload = { v: 1; accountId: string };

export const handler: OutboxHandler<RevokeSessionsPayload> = {
  kind: "auth.revokeSessions",
  schema: z.object({ v: z.literal(1), accountId: z.string().min(1) }),
  async handle(payload) {
    await getAuthOperations().revokeSessions(payload.accountId);
  },
};
