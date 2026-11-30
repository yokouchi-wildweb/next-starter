// src/domains/core/analytics/plugs/userLifecycle/dailyActivities.ts
// 利用者の節目 hardDeleting(物理削除の直前、同じ TX)で本人の日次アクティビティ(user_daily_activities)を消す。
// 表は users への FK を持たないので cascade では消えない。失敗したら物理削除ごと戻す(required)。
// 機能 analytics が閉じている間は表が無いことがあるので走らない

import { gate } from "@/featureGate";
import { deleteDailyActivitiesOfUser } from "@/domains/core/analytics/services/server/dauService";

import type { UserLifecycleItem } from "@/domains/core/user/types";

export const item: UserLifecycleItem = {
  required: true,
  enabled: () => gate.enabled("analytics"),
  hardDeleting: {
    tx: (event, tx) => deleteDailyActivitiesOfUser(event.userId, tx),
  },
};
