// src/domains/core/auth/scripts/tasks/switch.ts
// 切り替えの命令(D61 (2)、02-4 の骨)。メンテの厳しい段でも書いてよいただ 1 つのタスク: 埋め戻し → 確認 を
// allowFrozenWrites("switch-command") の中で流す(services/server/identity/switchCommand.ts)。
// - 埋め戻しが締切で止まった: incomplete(終了コード 2、同じ命令で続きから)
// - 確認で 1 件でもあった: 一覧を結果に残して失敗(打ち直せる)
// 02-9 が段を上げる・待つ・バックアップ・段を戻す・成功の記録を足す
import { TaskRerunnableError, taskIncomplete, type OneShotTask } from "@/lib/task";

export const task: OneShotTask = {
  name: "auth:switch",
  run: async () => {
    const [{ runSwitchCommand }, { checkCounts }] = await Promise.all([
      import("@/domains/core/auth/services/server/identity/switchCommand"),
      import("@/domains/core/auth/services/server/identity/backfill"),
    ]);
    const { backfill, check } = await runSwitchCommand();
    if (!check) return taskIncomplete({ backfill });
    if (!check.ok) {
      throw new TaskRerunnableError(`切り替えの確認で止めた: ${JSON.stringify(checkCounts(check))}`, { backfill, check });
    }
    return { backfill, check: checkCounts(check) };
  },
};
