// src/domains/core/setting/scripts/tasks/maintenance-unlock.ts
// 使い方: pnpm task setting:maintenance-unlock [-- --keep-maintenance]
// 人が解く 1 つの命令(D61 (1)): 切り替えの命令(auth:switch)が段を戻せずに落ち、メンテが厳しい段のまま残った時に段を normal に下ろす。
// 既定はメンテも切る(enabled false)。--keep-maintenance はメンテの有効を今のまま残し、段だけ下ろす(通常のメンテを続ける時)。
// 厳しい段でなければ何も書かない(結果 changed false)。何度流しても同じなので止める鍵は持たない。
// 手順は services/server/maintenanceUnlock.ts(厳しい段で書けるのは許し "manual-unlock" の中だけ)
import type { OneShotTask } from "@/lib/task";

const KEEP = "--keep-maintenance";

export const task: OneShotTask = {
  name: "setting:maintenance-unlock",
  run: async () => {
    // pnpm は "--" をそのまま渡してくるため除去する
    const args = process.argv.slice(3).filter((arg) => arg !== "--");
    const { settingService } = await import("@/domains/core/setting/services/server/settingService");
    return await settingService.unlockStrictMaintenance({ keepMaintenance: args.includes(KEEP) });
  },
};
