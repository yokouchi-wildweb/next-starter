// src/domains/core/auth/services/server/identity/lifecycle/runIdentityLifecycleItems.ts
// 身元の節目を項目の一覧で走らせる(一覧は渡す。生成物を読むのは ./runIdentityLifecycle.ts)。順は user の userLifecycle と同じ:
// enabled で絞る → tx の段の required(一覧の順、投げれば呼び手の TX ごと戻る)→ tx の段の任意(項目ごとに savepoint、
// 失敗はそこだけ戻して記録し続ける)→ afterCommit の段を積む(走らせるのは一番外のコミットの後)

import type { IdentityLifecycleEvents, IdentityLifecycleItem, IdentityLifecycleMilestone } from "@/domains/core/auth/types";
import type { DbTransaction } from "@/lib/crud/server";

/** 一覧の 1 行(生成物の形のうち走らせ手が読む欄) */
export type IdentityLifecycleEntry = { domain: string | null; name: string; plug: IdentityLifecycleItem };

/** afterCommit の段の積み先(user の節目と同じ順番待ち: 一番外のコミットの後に走る) */
export type IdentityAfterCommitSink = (task: { label: string; run: () => Promise<void> }) => void;

function labelOf(entry: IdentityLifecycleEntry, milestone: IdentityLifecycleMilestone): string {
  return `identityLifecycle ${entry.domain ?? "-"}/${entry.name}.${milestone}`;
}

export async function runIdentityLifecycleItems<M extends IdentityLifecycleMilestone>(
  entries: readonly IdentityLifecycleEntry[],
  milestone: M,
  event: IdentityLifecycleEvents[M],
  tx: DbTransaction,
  queueAfterCommit: IdentityAfterCommitSink,
): Promise<void> {
  const active = entries.filter((entry) => (entry.plug.enabled?.() ?? true) && entry.plug[milestone] !== undefined);
  const stageOf = (entry: IdentityLifecycleEntry) => entry.plug[milestone] as NonNullable<IdentityLifecycleItem[M]>;
  const isRequired = (entry: IdentityLifecycleEntry) => entry.plug.required ?? true;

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
      console.error(`[identityLifecycle] optional item failed: ${labelOf(entry, milestone)} (user ${event.userId})`, error);
    }
  }

  for (const entry of active) {
    const run = stageOf(entry).afterCommit;
    if (run) queueAfterCommit({ label: labelOf(entry, milestone), run: () => run(event) });
  }
}
