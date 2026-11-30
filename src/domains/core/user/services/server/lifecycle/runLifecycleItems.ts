// src/domains/core/user/services/server/lifecycle/runLifecycleItems.ts
// 項目の一覧を 1 つの節目で走らせる(一覧は渡す。生成物を読むのは ./runUserLifecycle.ts)。
// 順: enabled で絞る → tx の段の required(一覧の順、投げれば呼び手の TX ごと戻る)→ tx の段の任意(項目ごとに savepoint、
// 失敗はそこだけ戻して記録し続ける)→ afterCommit の段を積む(走らせるのは一番外のコミットの後、./transaction.ts)

import type { UserLifecycleEvents, UserLifecycleItem, UserLifecycleMilestone } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

/** 一覧の 1 行(生成物の形のうち走らせ手が読む欄) */
export type UserLifecycleEntry = { domain: string | null; name: string; plug: UserLifecycleItem };

export type AfterCommitSink = (task: { label: string; run: () => Promise<void> }) => void;

function labelOf(entry: UserLifecycleEntry, milestone: UserLifecycleMilestone): string {
  return `${entry.domain ?? "-"}/${entry.name}.${milestone}`;
}

export async function runLifecycleItems<M extends UserLifecycleMilestone>(
  entries: readonly UserLifecycleEntry[],
  milestone: M,
  event: UserLifecycleEvents[M],
  tx: DbTransaction,
  queueAfterCommit: AfterCommitSink,
): Promise<void> {
  const active = entries.filter((entry) => (entry.plug.enabled?.() ?? true) && entry.plug[milestone] !== undefined);
  const stageOf = (entry: UserLifecycleEntry) => entry.plug[milestone] as NonNullable<UserLifecycleItem[M]>;
  const isRequired = (entry: UserLifecycleEntry) => entry.plug.required ?? true;

  for (const entry of active.filter(isRequired)) {
    await stageOf(entry).tx?.(event, tx);
  }

  for (const entry of active.filter((e) => !isRequired(e))) {
    const run = stageOf(entry).tx;
    if (!run) continue;
    try {
      // savepoint: 入れ子の transaction。投げればこの項目の書き込みだけが戻る
      await tx.transaction(async (savepoint) => {
        await run(event, savepoint as DbTransaction);
      });
    } catch (error) {
      console.error(`[userLifecycle] optional item failed: ${labelOf(entry, milestone)} (user ${event.userId})`, error);
    }
  }

  for (const entry of active) {
    const run = stageOf(entry).afterCommit;
    if (run) queueAfterCommit({ label: labelOf(entry, milestone), run: () => run(event) });
  }
}
