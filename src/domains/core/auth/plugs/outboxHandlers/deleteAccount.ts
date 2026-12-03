// src/domains/core/auth/plugs/outboxHandlers/deleteAccount.ts
// 送り箱の処理 auth.deleteAccount: 物理削除で行が消える前に積んだ提供元のアカウントの id を、コミットの後に提供元から消す(D58 (2)・D37)。
// 在らなくても成功(口の deleteAccount の約束)= 何度届いても同じ。未設定は投げたまま(送り箱が数えずに保留する)

import { z } from "zod";

import { getAuthOperations } from "@/domains/core/auth/services/server/authPort";
import type { OutboxHandler } from "@/domains/core/outbox/points";

export type DeleteAccountPayload = { v: 1; accountId: string };

export const handler: OutboxHandler<DeleteAccountPayload> = {
  kind: "auth.deleteAccount",
  schema: z.object({ v: z.literal(1), accountId: z.string().min(1) }),
  async handle(payload) {
    await getAuthOperations().deleteAccount(payload.accountId);
  },
};
