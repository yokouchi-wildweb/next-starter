// src/domains/core/setting/plugs/routeFactoryMaintenance/maintenance.ts
//
// 点 routeFactoryMaintenance(API ルートの Factory のメンテナンスの判定、0〜1 個、宣言 src/lib/routeFactory/extensionPoints.ts)の上流の項目。
// 期間中の書く経路を止める。今の段(normal | strict、期間の外は null)を getActiveMaintenanceLevel で答え、
// バイパスは画面の proxy の項目(../proxyHandlers/maintenance.ts)と同じ canBypassMaintenance(厳しい段では lib が読まない)。
// 設定 maintenance.apis の足す・外すは routeSetting で答える(通常の段だけ、ルートの宣言の上に効く)。
// 宣言 { display: "page" } の GET を止める時の行き先は画面の proxy と同じ maintenance.redirectTo。
// 結ぶのは src/wiring/apiRoute.ts(生成された一覧 src/wiring/routeFactory.ts ごし)。経路の宣言は src/lib/routeFactory/README.md

import type { SessionUser } from "@/domains/core/auth/entities/session";

import { settingConfig } from "@/domains/setting/config";
import { settingService } from "@/domains/core/setting/services/server/settingService";
import { canBypassMaintenance } from "@/domains/core/setting/utils/maintenanceBypass";
import { createApiPass } from "@/domains/core/setting/utils/maintenancePass";
import type { RouteMaintenancePlug } from "@/lib/routeFactory/points";

export const plug: RouteMaintenancePlug<SessionUser> = {
  deps: {
    activeLevel: () => settingService.getActiveMaintenanceLevel(),
    canBypass: canBypassMaintenance,
    pagePath: settingConfig.maintenance.redirectTo,
    routeSetting: createApiPass(settingConfig.maintenance.apis),
  },
};
