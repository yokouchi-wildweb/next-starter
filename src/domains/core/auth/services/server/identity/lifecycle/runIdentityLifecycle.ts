// src/domains/core/auth/services/server/identity/lifecycle/runIdentityLifecycle.ts
// 身元の節目を受け口 identityLifecycle の全項目で走らせる(一覧 = 生成物 auth/extensions/identityLifecycle.ts、並び = <ドメイン>/<名前>)。
// TX と afterCommit の順番待ちは user の節目と共有する(withUserLifecycleTransaction の範囲。身元の節目と利用者の節目は
// 同じ一番外のコミットの後に積んだ順で走る)。tx を渡す = 呼び手の TX の中 / 渡さない = 自分で節目の TX を開く

import type { IdentityLifecycleEvents, IdentityLifecycleMilestone } from "@/domains/core/auth/types";
import { queueAfterCommit, withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import type { DbTransaction } from "@/lib/crud/server";

import { identityLifecycle } from "@/domains/core/auth/extensions/identityLifecycle";

import { runIdentityLifecycleItems } from "./runIdentityLifecycleItems";

export async function runIdentityLifecycle<M extends IdentityLifecycleMilestone>(
  milestone: M,
  event: IdentityLifecycleEvents[M],
  tx?: DbTransaction,
): Promise<void> {
  await withUserLifecycleTransaction(tx, (innerTx) =>
    runIdentityLifecycleItems(identityLifecycle, milestone, event, innerTx, queueAfterCommit),
  );
}
