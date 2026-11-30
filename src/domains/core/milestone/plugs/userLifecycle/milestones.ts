// src/domains/core/milestone/plugs/userLifecycle/milestones.ts
// 利用者の節目 hardDeleting(物理削除の直前、同じ TX)で本人の達成の行(milestones、利用者 × 鍵で 1 行)を消す。
// 表は users への FK を持たないので cascade では消えない。失敗したら物理削除ごと戻す(required)。
// 機能 milestone が閉じている間は表が無いことがあるので走らない

import { gate } from "@/featureGate";
import { milestoneService } from "@/domains/core/milestone/services/server/milestoneService";

import type { UserLifecycleItem } from "@/domains/core/user/types";

export const item: UserLifecycleItem = {
  required: true,
  enabled: () => gate.enabled("milestone"),
  hardDeleting: {
    tx: (event, tx) => milestoneService.bulkDeleteByQuery({ field: "user_id", op: "eq", value: event.userId }, tx),
  },
};
