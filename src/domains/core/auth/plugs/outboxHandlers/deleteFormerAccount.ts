// src/domains/core/auth/plugs/outboxHandlers/deleteFormerAccount.ts
// 送り箱の処理 auth.deleteFormerAccount: 口 auth を自前(local)に移した後の物理削除で、その人の以前の Firebase のアカウントをコミットの後に消す。
// 積むのは plugs/userLifecycle/providerAccount.ts(選んだ口が local の時だけ)。uid = users.id の写しは auth.deleteCustomTokenAccount の仕事で、ここには来ない
// - 走る時に見る: まだ誰かのアカウントなら(users.id か、どれかの身元の subject)消さずに 1 行残して済み。引けない時は投げる(誰の物でもないと取り違えない)
// - 在らなくても成功 = 何度届いても同じ。鍵が未設定なら投げたまま(送り箱が数えずに保留する)
// - ほかの誤りは全部投げたまま(auth/configuration-not-found も): このアカウントはメールを持つので、消せたと言い切れない時は隔離で人に知らせる

import { z } from "zod";

import { isAppAccount } from "@/domains/core/auth/services/server/identity/isAppAccount";
import type { OutboxHandler } from "@/domains/core/outbox/points";
import { deleteAuthUser } from "@/lib/firebase/server";

export type DeleteFormerAccountPayload = { v: 1; uid: string };

export const handler: OutboxHandler<DeleteFormerAccountPayload> = {
  kind: "auth.deleteFormerAccount",
  schema: z.object({ v: z.literal(1), uid: z.string().min(1) }),
  async handle(payload, ctx) {
    if (await isAppAccount(payload.uid)) {
      console.warn(JSON.stringify({ event: "former account kept (still used by a user)", domain: "auth", jobId: ctx.id }));
      return;
    }
    await deleteAuthUser(payload.uid);
  },
};
