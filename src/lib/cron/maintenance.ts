// src/lib/cron/maintenance.ts
//
// メンテナンス中にタスクを飛ばすかの判定(純関数)。route(./createCronRoute.ts)と `pnpm task --due`(scripts/runner/task/run.ts)が同じ判定を使う。
// 段の読みは lib が持たない: 点 cronMaintenance の項目(上流は setting)が今の段を答える。

/** メンテナンスの段(lib の語)。normal = 通常、strict = 厳しい(切り替えの凍結) */
export type CronMaintenanceLevel = "normal" | "strict";

/** task.ts の maintenance の宣言: "pass" = 通常の段では走る、"always" = どちらの段でも走る */
export type CronMaintenanceDeclaration = "pass" | "always";

/**
 * この段でタスクを飛ばすか。
 * - 期間の外(null): 走る
 * - 通常の段: "pass" か "always" の宣言だけ走る
 * - 厳しい段: "always" の宣言だけ走る
 */
export function skipsForMaintenance(declaration: CronMaintenanceDeclaration | undefined, level: CronMaintenanceLevel | null): boolean {
  if (level === null || declaration === "always") return false;
  if (level === "normal") return declaration !== "pass";
  return true;
}
