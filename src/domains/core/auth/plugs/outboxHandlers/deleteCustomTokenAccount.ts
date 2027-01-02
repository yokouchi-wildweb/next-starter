// src/domains/core/auth/plugs/outboxHandlers/deleteCustomTokenAccount.ts
// 送り箱の処理 auth.deleteCustomTokenAccount: 物理削除で、カスタムトークンが入る Firebase のアカウント(uid = users.id。
// createFirebaseToken・localLogin が発行する)をコミットの後に消す。以前の Firebase のアカウント(auth.deleteFormerAccount)とは別の物。
// 在らなくても成功(一度もトークンで入っていない利用者には無い)= 何度届いても同じ。鍵が未設定なら投げたまま(送り箱が数えずに保留する)
// auth/configuration-not-found(Firebase Auth を一度も用意していないプロジェクトが返す。公式の説明は無く、実物の応答で見た)も「消す物が無い」として警告つきの成功。
// この写しはメール・電話番号・パスワードを持たないので、見立てが外れても残るのは空のアカウントだけ。ほかの処理は同じ誤りを投げたまま

import { z } from "zod";

import type { OutboxHandler } from "@/domains/core/outbox/points";
import { hasFirebaseErrorCode } from "@/lib/firebase";
import { deleteAuthUser } from "@/lib/firebase/server";

export type DeleteCustomTokenAccountPayload = { v: 1; uid: string };

export const handler: OutboxHandler<DeleteCustomTokenAccountPayload> = {
  kind: "auth.deleteCustomTokenAccount",
  schema: z.object({ v: z.literal(1), uid: z.string().min(1) }),
  async handle(payload) {
    try {
      await deleteAuthUser(payload.uid);
    } catch (error) {
      if (!hasFirebaseErrorCode(error, "auth/configuration-not-found")) throw error;
      console.warn(JSON.stringify({ event: "custom token account not deleted (no Firebase Auth in this project)", domain: "auth" }));
    }
  },
};
