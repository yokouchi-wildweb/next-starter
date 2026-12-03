// src/domains/core/auth/services/server/identity/switchCommand.ts
//
// 切り替えの命令(D61 (2)・D19・D103)の骨(02-4)。pnpm task auth:switch が呼ぶ。メンテの厳しい段でも書いてよい書き手は
// この命令だけ: 取引を開く前に allowFrozenWrites("switch-command") で包み(凍結中に開いた取引は読み取り専用のまま)、
// 埋め戻し(./backfill)→ 確認 の順に流す。埋め戻しが締切で止まれば確認はせずに incomplete(同じ命令で続きから)。
// 02-9 が足す物: 厳しい段に上げる・走っている要求を流し切るまで待つ・バックアップ・段を戻す・成功の記録(task_runs、D103)

import { allowFrozenWrites } from "@/lib/drizzle";

import { runIdentityBackfill, runIdentityCheck, type BackfillResult, type IdentityCheckReport } from "./backfill";

export type SwitchCommandResult = {
  backfill: BackfillResult;
  /** 埋め戻しが締切で止まった時は null(確認していない) */
  check: IdentityCheckReport | null;
};

export function runSwitchCommand(options: { budgetMs?: number } = {}): Promise<SwitchCommandResult> {
  return allowFrozenWrites("switch-command", async () => {
    const backfill = await runIdentityBackfill(options);
    if (backfill.incomplete) return { backfill, check: null };
    return { backfill, check: await runIdentityCheck() };
  });
}
