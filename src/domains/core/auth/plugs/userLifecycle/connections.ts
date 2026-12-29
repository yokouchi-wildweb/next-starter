// src/domains/core/auth/plugs/userLifecycle/connections.ts
// 退会・ソフトデリートの後片付け(節目 cleanup)で、外部のつながりを D63 (7) のとおり片づける(services/server/connections/withdraw.ts)。
// tx の段だけ: login 以外の許可を外し、login の許可を持たない身元を消し、使えなくした鍵の取り消しは送り箱に積む(取引の中で提供元を呼ばない)。
// 積んだ行は入口の合図が本体の後に 1 回押す(送り箱の enqueueOutbox が積む。保証は定期処理 outbox-dispatch)。送り箱は ../../services/server/outboxScope.ts から読む(門番で確かめる)

// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import type { UserLifecycleItem } from "@/domains/core/user/types";

import { withdrawConnections } from "../../services/server/connections/withdraw";
import { enqueueInTx } from "../../services/server/outboxScope";

export const item: UserLifecycleItem = {
  required: true,
  cleanup: {
    tx: async (event, tx) => {
      await withdrawConnections(event.userId, tx, (input) => enqueueInTx(tx, input));
    },
  },
};
