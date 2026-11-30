// src/domains/core/userCounter/plugs/userLifecycle/counters.ts
// 利用者の節目 hardDeleting(物理削除の直前、同じ TX)で本人のカウンタ(user_counters・user_daily_counters)を消す。
// どちらの表も users への FK を持たないので cascade では消えない。失敗したら物理削除ごと戻す(required)。
// 機能 userCounter が閉じている間は表が無いことがあるので走らない

import { gate } from "@/featureGate";
import { counterService } from "@/domains/core/userCounter/services/server/counterService";

import type { UserLifecycleItem } from "@/domains/core/user/types";

export const item: UserLifecycleItem = {
  required: true,
  enabled: () => gate.enabled("userCounter"),
  hardDeleting: {
    tx: (event, tx) => counterService.deleteAllOfUser(event.userId, tx),
  },
};
