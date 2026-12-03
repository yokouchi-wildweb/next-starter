// src/app/api/cron/auth-intent-reconcile/task.ts
// 資格の操作の照合 — cron タスク定義（実行時刻・呼ぶ関数）
// 処理本体はドメイン側（auth/services/server/credentials/reconcile.ts）。vercel.json のエントリは pnpm generate cron がこのファイルから生成する
// 機能の門は持たない: auth は常設（src/domains/core/auth/README.md「Internals」資格の操作）

import type { CronTaskDefinition } from "@/lib/cron";

export const cronTask: CronTaskDefinition = {
  name: "auth-intent-reconcile",
  description: "提供元への資格の操作で ② と ③ の間に止まった意図を、提供元と DB を見比べて閉じる（行の無いアカウントは消す）",
  schedule: "*/15 * * * *", // 15 分ごと（--plan hobby では 1 日 1 回になる: 閉じるのが遅れるだけで壊れない）
  run: async () => {
    const { runIntentReconcile } = await import("@/domains/core/auth/services/server/credentials/reconcile");
    return await runIntentReconcile();
  },
};
