// src/domains/core/auth/scripts/tasks/switch.ts
// 切り替えの命令(D61 (2) D19 D91 (e) D103)。手順は services/server/identity/switchCommand.ts、運用の手引きは auth の Internals.md「切り替えの命令」。
// 引数:
//   --backup-to=<パス>        上流のバックアップの段(pg_dump)の行き先(必須。差替点 taskBackup を替えた fork はその実装の引数)
//   --app-url=<URL>           守りの入った版を確かめる配備先(何度でも。省略 = getAppBaseUrl())
//   --budget-minutes=<分>     埋め戻しと仮の行の削除の締切(省略 = 360)
//   --dry-run                 試し走り: 仮の行を消させない外部キーの一覧と消す仮の行の数を出すだけ(何も書かない。ランナーが dry-run と記録し鍵を取らない = 成功の記録にならない)
// 終わり方:
//   - 開始の確かめで止めた(守りの無い版・行き先が無い …): TaskNotStartedError(何も書いていない、記録 failed)
//   - 仮の行を消させない外部キー(RESTRICT / NO ACTION)の行があった(D153): 開始で見つけた = TaskNotStartedError(何も書いていない)、
//     削除の直前で見つけた = TaskRerunnableError(写した後・何も消していない、段は戻した)。どちらも表.列と利用者 id と直し方を文に出す
//   - 確かめで 1 件でもあった: 一覧を結果に残して失敗(TaskRerunnableError、段は戻した。直して打ち直す)
//   - 締切で止まった: incomplete(終了コード 2、段は戻した。同じ命令で始めから)
//   - 成功: 実行の記録 task_runs の auth:switch succeeded と結果の数 = 成功の記録(D103 の守りが読む)
// 止める鍵 auth-switch: 成功した切り替えは二度と流さない(成功の後は古い表が元でない。確かめ直しは auth:identity-check)。
// 途中で落ちた実行は結果不明(確かめて pnpm task --resolve <runId> succeeded|failed)
import { TaskNotStartedError, TaskRerunnableError, taskIncomplete, type OneShotTask } from "@/lib/task";

const APP_URL = "--app-url";
const BUDGET = "--budget-minutes";

function valuesOf(args: readonly string[], name: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith(`${name}=`)) values.push(args[i].slice(name.length + 1));
    else if (args[i] === name && args[i + 1] !== undefined) values.push(args[i + 1]);
  }
  return values.filter((value) => value.trim() !== "");
}

export const task: OneShotTask = {
  name: "auth:switch",
  stopKeys: () => ["auth-switch"],
  dryRun: true,
  run: async () => {
    const args = process.argv.slice(3).filter((arg) => arg !== "--");
    const [{ runSwitchCommand, runSwitchDryRun }, { checkCounts }, { describePendingBlockers }, { getAppBaseUrl }] = await Promise.all([
      import("@/domains/core/auth/services/server/identity/switchCommand"),
      import("@/domains/core/auth/services/server/identity/backfill"),
      import("@/domains/core/auth/services/server/identity/pendingBlockers"),
      import("@/lib/url"),
    ]);
    if (args.includes("--dry-run")) {
      const dry = await runSwitchDryRun();
      console.log(`試し走り: 消す仮の行 ${dry.pending} 件`);
      console.log(dry.blockers.blockers.length > 0 ? describePendingBlockers(dry.blockers) : "仮の行を消させない外部キーの行はありません");
      return { ...dry };
    }
    let appUrls = valuesOf(args, APP_URL);
    if (appUrls.length === 0) {
      try {
        appUrls = [getAppBaseUrl()];
      } catch (error) {
        throw new TaskNotStartedError(`配備先の URL が決まりません(${APP_URL}=<URL> を渡すか APP_BASE_URL を設定): ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const [budget] = valuesOf(args, BUDGET);
    const budgetMinutes = budget === undefined ? undefined : Number(budget);
    if (budgetMinutes !== undefined && !(Number.isFinite(budgetMinutes) && budgetMinutes > 0)) {
      throw new TaskNotStartedError(`${BUDGET} は正の数(分): ${budget}`);
    }

    const result = await runSwitchCommand({ args, appUrls, budgetMs: budgetMinutes === undefined ? undefined : budgetMinutes * 60_000 });
    if (result.status === "blocked") {
      const message = `${describePendingBlockers(result.blockers)}`;
      if (result.at === "start") throw new TaskNotStartedError(`切り替えを始めずに止めた(段も上げていない)。${message}`);
      throw new TaskRerunnableError(`仮の行を消す前に止めた(写した後・何も消さず、段は戻した)。${message}`, {
        guards: result.guards,
        backup: result.backup,
        backfill: result.backfill,
        check: checkCounts(result.check),
        blockers: result.blockers,
      });
    }
    const summary = { guards: result.guards, backup: result.backup, backfill: result.backfill };
    if (result.status === "incomplete") {
      return taskIncomplete({ ...summary, check: result.check ? checkCounts(result.check) : null, pending: result.pending });
    }
    if (result.status === "stopped") {
      throw new TaskRerunnableError(`切り替えの確認で止めた(仮の行は消さず、段は戻した): ${JSON.stringify(checkCounts(result.check))}`, { ...summary, check: result.check });
    }
    return { ...summary, check: checkCounts(result.check), pending: result.pending };
  },
};
