// src/domains/core/user/scripts/tasks/hard-delete.ts
// 退会済みのユーザーの物理削除(運用コマンド)。中身は userService.hardDelete(監査 user.hard_deleted・節目 hardDeleting・行の削除)を 1 人ずつ
// 使い方: pnpm task user:hard-delete -- --users <id>[,<id>...] --reason "<理由>" [--dry-run]
//   まず --dry-run で消す人と飛ばす人を確かめ、--dry-run を外して実行する
// 消すのは status = withdrawn の人だけ(生きている人・休会・停止中は消さずに止める: 何も書かない)。
// 用途の例: 切り替えの命令の確かめが止めた退会済みの重複の行(同じ外部アカウントを指す 2 行目、auth の Internals.md「切り替えの命令」)
// 止める鍵は無い: 打ち直すと消えた人は「見つからない」で飛ばすので、途中で落ちても同じ指定で打ち直せる

import { idsOfFileText } from "./lib.bulkChangeStatusArgs";
import { TaskNotStartedError, type OneShotTask } from "@/lib/task";

export const HARD_DELETE_USAGE = 'pnpm task user:hard-delete -- --users <id>[,<id>...] --reason "<理由>" [--dry-run]';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const valueOf = (args: readonly string[], flag: string): string | undefined => {
  const at = args.indexOf(flag);
  if (at >= 0) return args[at + 1];
  return args.find((arg) => arg.startsWith(`${flag}=`))?.slice(flag.length + 1);
};

export const task: OneShotTask = {
  name: "user:hard-delete",
  dryRun: true,
  run: async () => {
    const args = process.argv.slice(3).filter((arg) => arg !== "--");
    const fail = (why: string): never => {
      throw new TaskNotStartedError(`user:hard-delete: ${why}\n使い方: ${HARD_DELETE_USAGE}`);
    };
    const users = valueOf(args, "--users");
    if (!users || users.startsWith("--")) fail("--users <id>[,<id>...] は必須です");
    const reason = valueOf(args, "--reason")?.trim();
    if (!reason || reason.startsWith("--")) fail('--reason "<理由>" は必須です(監査に残る)');
    const userIds = [...new Set(idsOfFileText((users as string).replaceAll(",", "\n")))];
    const bad = userIds.filter((id) => !UUID.test(id));
    if (bad.length > 0) fail(`id の形でない: ${bad.join(", ")}`);
    const dryRun = args.includes("--dry-run");

    const { userService } = await import("@/domains/core/user/services/server/userService");
    const targets: string[] = [];
    const skipped: { userId: string; why: string }[] = [];
    const living: string[] = [];
    for (const userId of userIds) {
      const user = await userService.findByIdWithSecrets(userId);
      if (!user) skipped.push({ userId, why: "見つからない(消えている)" });
      else if (user.status !== "withdrawn") living.push(`${userId} (${user.status})`);
      else targets.push(userId);
    }
    // 退会済みでない人が 1 人でも居れば何も消さない(渡した並びの誤り)
    if (living.length > 0) fail(`退会済みでない人は消せません: ${living.join(", ")}`);

    const mark = dryRun ? "[dry-run] " : "";
    for (const row of skipped) console.log(`${mark}飛ばす ${row.userId}: ${row.why}`);
    if (!dryRun) {
      for (const userId of targets) await userService.hardDelete({ userId, reason: reason as string });
    }
    console.log(`${mark}${dryRun ? "消す" : "消した"} ${targets.length} 人 / 飛ばす ${skipped.length} 人`);
    return { dryRun, deleted: dryRun ? [] : targets, wouldDelete: dryRun ? targets : [], skipped };
  },
};
