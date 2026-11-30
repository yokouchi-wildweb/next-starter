// src/domains/core/user/services/server/lifecycle/runUserLifecycle.ts
// 節目を受け口 userLifecycle の全項目で走らせる(一覧 = 生成物 user/extensions/userLifecycle.ts、並び = <ドメイン>/<名前>)。
// tx を渡す = 呼び手の TX の中(一番外は withUserLifecycleTransaction で開いてあること)。渡さない = 自分で節目の TX を開く

import type { UserLifecycleEvents, UserLifecycleMilestone } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { userLifecycle } from "@/domains/core/user/extensions/userLifecycle";

import { runLifecycleItems } from "./runLifecycleItems";
import { queueAfterCommit, withUserLifecycleTransaction } from "./transaction";

export async function runUserLifecycle<M extends UserLifecycleMilestone>(
  milestone: M,
  event: UserLifecycleEvents[M],
  tx?: DbTransaction,
): Promise<void> {
  await withUserLifecycleTransaction(tx, (innerTx) =>
    runLifecycleItems(userLifecycle, milestone, event, innerTx, queueAfterCommit),
  );
}
