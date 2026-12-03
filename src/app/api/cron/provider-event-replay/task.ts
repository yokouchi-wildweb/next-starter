// src/app/api/cron/provider-event-replay/task.ts
// 提供元の出来事の受け取りの記録を後で流し直す — cron タスク定義（実行時刻・呼ぶ関数）
// 処理本体はドメイン providerEvent(services/server/replay.ts)。どの記録をどう処理するかは増設点 providerEventProcessors の項目
// (auth の "connection:"・messaging の "messaging:"。決済は項目を持たない)。vercel.json のエントリは pnpm generate cron がこのファイルから生成する
// 機能の門は持たない(providerEvent は常設)
// メンテナンス "pass": 通常の段では走る、厳しい段(切り替えの凍結)では飛ばす(凍結の間は受け口が記録だけ、解けた後のこの回で流す)

import type { CronTaskDefinition } from "@/lib/cron";

/** route の maxDuration(300 秒)から 1 ページの処理と起動・後片付けの余裕を引いた予算 */
const BUDGET_MS = 240_000;

export const cronTask: CronTaskDefinition = {
  name: "provider-event-replay",
  description: "提供元の出来事(webhook)の未処理の受け取りの記録を古い順に流し直す(厳しい段で記録だけした行・処理に失敗した行、失敗の上限で隔離、予算の内)",
  schedule: "*/5 * * * *", // 5 分ごと（--plan hobby では 1 日 1 回になる: 遅れるだけで壊れない）
  maintenance: "pass",
  run: async () => {
    const { providerEventService } = await import("@/domains/core/providerEvent/services/server");
    return await providerEventService.runProviderEventReplay({ budgetMs: BUDGET_MS });
  },
};
