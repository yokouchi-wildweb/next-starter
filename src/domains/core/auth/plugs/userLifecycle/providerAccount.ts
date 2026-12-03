// src/domains/core/auth/plugs/userLifecycle/providerAccount.ts
// 物理削除の直前(hardDeleting の tx の段)に、提供元(口 auth)のアカウントの id を送り箱に積む(auth.deleteAccount、D58 (2)・D37)。
// 行が消える前に id を読んで積み、提供元を消すのはコミットの後の送り箱(取引の中で提供元を呼ばない、D58 (4))。
// 対象は提供元がアカウントを持つ行だけ: local(自前の資格)と custom(ゲスト・シードのデモ利用者)は飛ばす。
// メール・電話の提供元への写しはここに無い: 書き換える user の書き手が受け口 userProviderAccount の setLoginEmail / setLoginPhone を呼ぶ(資格の操作の 3 段)

import { enqueueOutbox, kickOutbox } from "@/domains/core/outbox/services/server";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { findProviderAccount } from "@/domains/core/user/services/server/finders/findProviderAccount";
import { queueAfterCommit } from "@/domains/core/user/services/server/lifecycle/transaction";
import type { UserLifecycleItem } from "@/domains/core/user/types";

import type { DeleteAccountPayload } from "../outboxHandlers/deleteAccount";

/** 提供元がアカウントを持たない providerType(自前の資格・デモ利用者) */
const NOT_PROVIDER_HELD: ReadonlySet<string> = new Set(["local", "custom"]);

export const item: UserLifecycleItem = {
  required: true,
  hardDeleting: {
    tx: async (event, tx) => {
      const account = await findProviderAccount(event.userId, tx);
      if (!account || NOT_PROVIDER_HELD.has(account.providerType) || !account.providerUid) return;
      const payload: DeleteAccountPayload = { v: 1, accountId: account.providerUid };
      const { id, duplicate } = await enqueueOutbox(tx, {
        kind: "auth.deleteAccount",
        payload,
        idempotencyKey: `${event.userId}:${account.providerUid}`,
      });
      // コミットの後に 1 回押す(保証は定期処理 outbox-dispatch)
      if (!duplicate) queueAfterCommit({ label: "auth/providerAccount.hardDeleting kick", run: async () => kickOutbox([id]) });
    },
  },
};
