// src/domains/core/setting/plugs/cronMaintenance/maintenance.ts
//
// 点 cronMaintenance(cron のメンテナンスの判定、0〜1 個、宣言 src/lib/cron/extensionPoints.ts)の上流の項目。
// 今の段(normal | strict、期間の外は null)を答える(API と同じ getActiveMaintenanceLevel)。
// 通常の段は task.ts で maintenance: "pass" | "always" のタスク、厳しい段は "always" のタスクだけ走る(判定は @/lib/cron の skipsForMaintenance)。
// 結ぶのは src/wiring/cronRoute.ts(生成された一覧 src/wiring/cron.ts ごし)


import { settingService } from "@/domains/core/setting/services/server/settingService";
import type { CronMaintenancePlug } from "@/lib/cron/points";

export const plug: CronMaintenancePlug = {
  deps: {
    activeLevel: () => settingService.getActiveMaintenanceLevel(),
  },
};
