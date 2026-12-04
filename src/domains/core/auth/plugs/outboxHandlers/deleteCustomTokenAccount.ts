// src/domains/core/auth/plugs/outboxHandlers/deleteCustomTokenAccount.ts
// 送り箱の処理 auth.deleteCustomTokenAccount: 物理削除で、カスタムトークンが入る Firebase のアカウント(uid = users.id。
// createFirebaseToken・localLogin が発行する)をコミットの後に消す。選んだ認証の実装のアカウント(auth.deleteAccount)とは別の物。
// 在らなくても成功(一度もトークンで入っていない利用者には無い)= 何度届いても同じ。鍵が未設定なら投げたまま(送り箱が数えずに保留する)

import { z } from "zod";

import type { OutboxHandler } from "@/domains/core/outbox/points";
import { deleteAuthUser } from "@/lib/firebase/server";

export type DeleteCustomTokenAccountPayload = { v: 1; uid: string };

export const handler: OutboxHandler<DeleteCustomTokenAccountPayload> = {
  kind: "auth.deleteCustomTokenAccount",
  schema: z.object({ v: z.literal(1), uid: z.string().min(1) }),
  async handle(payload) {
    await deleteAuthUser(payload.uid);
  },
};
