// src/domains/core/user/services/server/lifecycle/runUserLifecycle.ts
// 節目を受け口 userLifecycle の全項目で走らせる(一覧 = 生成物 user/extensions/userLifecycle.ts、並び = <ドメイン>/<名前>)。
// 走らせ手は lib の場面の走らせ手(runSceneItems: required を一覧の順 → 任意を savepoint → afterCommit を確定の後の待ち行列へ)。
// tx を渡す = 呼び手の TX の中(一番外は withAfterCommit(@/lib/drizzle)で開いてあること、範囲の外の tx は投げる)。渡さない = 自分で節目の TX を開く

import { withAfterCommit } from "@/lib/drizzle";
import { runSceneItems } from "@/lib/scenes/server";

import type { UserLifecycleEvents, UserLifecycleMilestone } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { userLifecycle } from "@/domains/core/user/extensions/userLifecycle";

import { lifecycleEntries, userLifecycleScenes } from "./scenes";

export async function runUserLifecycle<M extends UserLifecycleMilestone>(
  milestone: M,
  event: UserLifecycleEvents[M],
  tx?: DbTransaction,
): Promise<void> {
  const scene = userLifecycleScenes[milestone];
  await withAfterCommit(tx, (innerTx) => runSceneItems(scene, lifecycleEntries(userLifecycle, milestone), event, innerTx));
}
