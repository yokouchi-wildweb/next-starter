// src/domains/core/auth/plugs/userLifecycle/connections.ts
// 退会・ソフトデリートの後片付け(節目 cleanup)で、外部のつながりを D63 (7) のとおり片づける(services/server/connections/withdraw.ts)。
// tx の段だけ: login 以外の許可を外し、login の許可を持たない身元を消し、使えなくした鍵の取り消しは送り箱に積む(取引の中で提供元を呼ばない)。
// 積んだ行はコミットの後に 1 回押す(保証は定期処理 outbox-dispatch)

import { enqueueOutbox, kickOutbox } from "@/domains/core/outbox/services/server";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { queueAfterCommit } from "@/domains/core/user/services/server/lifecycle/transaction";
import type { UserLifecycleItem } from "@/domains/core/user/types";

import { withdrawConnections } from "../../services/server/connections/withdraw";

export const item: UserLifecycleItem = {
  required: true,
  lostOnRejoin: "ログイン以外の外部のアカウントのつながり(LINE の通知・X の連携など)",
  cleanup: {
    tx: async (event, tx) => {
      const queued: string[] = [];
      await withdrawConnections(event.userId, tx, async (input) => {
        const result = await enqueueOutbox(tx, input);
        if (!result.duplicate) queued.push(result.id);
        return result;
      });
      if (queued.length > 0) queueAfterCommit({ label: "auth/connections revokeProviderKey kick", run: async () => kickOutbox(queued) });
    },
  },
};
