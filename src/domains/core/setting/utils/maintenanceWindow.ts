// src/domains/core/setting/utils/maintenanceWindow.ts
// メンテナンスの期間と段の判定(純関数。読み先が DB でもコードでも同じ判定)。読み手は settingService.getActiveMaintenanceLevel

import type { SettingValues } from "../entities/model";

export type MaintenanceValue = SettingValues["maintenance"];

/** メンテナンスの段: normal = 通常、strict = 厳しい(書き込みは "always" の route だけ、cron も "always" だけ) */
export type MaintenanceLevel = MaintenanceValue["level"];

/**
 * その時刻のメンテナンスの段。期間の外なら null。
 * 期間 = 有効で、開始の後・終了の前(開始・終了の null は端なし)
 */
export function activeMaintenanceLevel(value: MaintenanceValue, nowMs: number): MaintenanceLevel | null {
  if (!value.enabled) return null;
  const start = value.startAt ? new Date(value.startAt).getTime() : null;
  const end = value.endAt ? new Date(value.endAt).getTime() : null;
  if (start !== null && nowMs < start) return null;
  if (end !== null && nowMs >= end) return null;
  return value.level;
}
