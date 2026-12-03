// src/domains/core/auth/plugs/userLifecycle/providerAccount.ts
// 物理削除の直前(hardDeleting の tx の段)に、提供元(口 auth)のアカウントの id を送り箱に積む(auth.deleteAccount、D58 (2)・D37)。
// 行が消える前に id を読んで積み、提供元を消すのはコミットの後の送り箱(取引の中で提供元を呼ばない、D58 (4))。
// 対象は選んだ実装がアカウントを持つ利用者だけ(身元の表の providerAccountOf、02-6): 自前の実装・身元の無い利用者(デモ・外部ログインだけ)は飛ばす。
// メール・電話の提供元への写しはここに無い: 書き換える user の書き手が受け口 userProviderAccount の setLoginEmail / setLoginPhone を呼ぶ(資格の操作の 3 段)

import { enqueueOutbox, kickOutbox } from "@/domains/core/outbox/services/server";
import { queueAfterCommit } from "@/domains/core/user/services/server/lifecycle/transaction";
import type { UserLifecycleItem } from "@/domains/core/user/types";

import { providerAccountOf } from "../../services/server/identity/identityReads";

import type { DeleteAccountPayload } from "../outboxHandlers/deleteAccount";

export const item: UserLifecycleItem = {
  required: true,
  hardDeleting: {
    tx: async (event, tx) => {
      const account = await providerAccountOf(event.userId, tx);
      if (!account) return;
      const payload: DeleteAccountPayload = { v: 1, accountId: account.subject };
      const { id, duplicate } = await enqueueOutbox(tx, {
        kind: "auth.deleteAccount",
        payload,
        idempotencyKey: `${event.userId}:${account.subject}`,
      });
      // コミットの後に 1 回押す(保証は定期処理 outbox-dispatch)
      if (!duplicate) queueAfterCommit({ label: "auth/providerAccount.hardDeleting kick", run: async () => kickOutbox([id]) });
    },
  },
};
