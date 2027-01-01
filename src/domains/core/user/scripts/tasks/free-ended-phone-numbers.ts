// src/domains/core/user/scripts/tasks/free-ended-phone-numbers.ts
// すでに退会・論理削除した人の行に残る電話番号と確認済みの印を消し、番号をまた使えるようにする(運用コマンド)
// - pnpm task user:free-ended-phone-numbers = 試し走り(件数だけ。--dry-run も同じ) | -- --apply = 本実行。何度でも打てる(済んだ行は当たらない)
// - 凍結された人の番号は残す。退会の履歴が無い行は消さずに数える: 先に pnpm task user:status-history-backfill で履歴を戻してから打ち直す。
//   それでも残る行を消すのは --include-unknown(凍結された人がいないと運用者が確かめた時だけ)
// 中身: services/server/phoneNumber/freeEndedPhoneNumbers.ts

import { TaskNotStartedError, type OneShotTask } from "@/lib/task";

const USAGE = "pnpm task user:free-ended-phone-numbers -- [--dry-run | --apply] [--include-unknown]";
const FLAGS = ["--dry-run", "--apply", "--include-unknown"];

export const task: OneShotTask = {
  name: "user:free-ended-phone-numbers",
  dryRun: true,
  run: async () => {
    const args = process.argv.slice(3).filter((arg) => arg !== "--");
    const apply = args.includes("--apply");
    if (args.some((arg) => !FLAGS.includes(arg)) || (apply && args.includes("--dry-run"))) {
      throw new TaskNotStartedError(`user:free-ended-phone-numbers: 引数が違います\n使い方: ${USAGE}`);
    }
    const { freeEndedPhoneNumbers } = await import("@/domains/core/user/services/server/phoneNumber");
    const result = await freeEndedPhoneNumbers({ dryRun: !apply, includeUnknown: args.includes("--include-unknown") });
    console.log(
      `${apply ? "" : "[dry-run] "}番号を${apply ? "消した" : "消す"} ${result.freed} 人 / 凍結された人なので残す ${result.keptBanned} 人 / 退会の履歴が無いので残す ${result.keptUnknown} 人`,
    );
    if (result.keptUnknown > 0) {
      console.log("退会の履歴が無い人は、凍結されていたか分かりません。先に pnpm task user:status-history-backfill で履歴を戻し、このコマンドを打ち直してください");
    }
    return result;
  },
};
