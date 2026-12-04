// src/domains/core/setting/services/server/maintenanceUnlock.ts
//
// 人が解く 1 つの命令(D61 (1)、pnpm task setting:maintenance-unlock): 切り替えの命令(auth:switch)が段を戻せずに落ち、
// メンテが厳しい段のまま残った時に、段を normal に下ろす。厳しい段で書いてよい書き手 "manual-unlock" はここだけ。
// - 保存されている段が strict でなければ何も書かない({ changed: false })。メンテの設定がコードで持つキーなら 409(コードで下ろす)
// - 下ろし方: 段 normal。enabled は keepMaintenance なら今のまま、既定は false(メンテを切る)。期間(startAt / endAt)は今のまま
// - allowFrozenWrites("manual-unlock") は取引を開く前に開く(凍結中に開いた取引は読み取り専用のまま)。保存と監査 1 行は同じ取引
// - 記録 1 行 {"scope":"setting","event":"maintenance unlocked",…}
// 依存は createMaintenanceUnlock に渡す(単体テストは偽物、本物の束は ./settingService.ts)

import { allowFrozenWrites } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";

import type { MaintenanceValue } from "../../utils/maintenanceWindow";

/** 監査の action(下ろした記録) */
export const MAINTENANCE_UNLOCKED_ACTION = "setting.maintenance.unlocked";

export type MaintenanceUnlockAudit = {
  targetType: "setting";
  targetId: "global";
  action: typeof MAINTENANCE_UNLOCKED_ACTION;
  before: { maintenance: MaintenanceValue };
  after: { maintenance: MaintenanceValue };
  metadata: { keepMaintenance: boolean };
};

export type MaintenanceUnlockDeps<Tx> = {
  /** 保存されているキー maintenance(行が無ければ既定値) */
  readMaintenance: () => Promise<MaintenanceValue>;
  /** キー maintenance がコードで持つキーか(config の codeValues) */
  isCodeValue: () => boolean;
  /** 取引を開いて fn を流す */
  transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  /** キー maintenance を保存する(設定の唯一の書き手 save.ts) */
  save: (maintenance: MaintenanceValue, tx: Tx) => Promise<void>;
  audit: (input: MaintenanceUnlockAudit, tx: Tx) => Promise<void>;
  /** 保存の後: 読みのメモを捨てる */
  afterWrite: () => void;
  log: (line: Record<string, unknown>) => void;
};

export type MaintenanceUnlockResult =
  | { changed: false; maintenance: MaintenanceValue }
  | { changed: true; before: MaintenanceValue; after: MaintenanceValue };

export function createMaintenanceUnlock<Tx>(deps: MaintenanceUnlockDeps<Tx>) {
  /** 厳しい段を normal に下ろす(keepMaintenance = メンテの有効を今のまま残す) */
  async function unlockStrictMaintenance(options: { keepMaintenance: boolean }): Promise<MaintenanceUnlockResult> {
    if (deps.isCodeValue()) {
      throw new DomainError("メンテナンスの設定はコードで管理しています。config の codeValues で段を下ろしてください", { status: 409 });
    }
    const before = await deps.readMaintenance();
    if (before.level !== "strict") {
      deps.log({ scope: "setting", event: "maintenance unlock skipped", reason: "not strict", maintenance: before });
      return { changed: false, maintenance: before };
    }
    const after: MaintenanceValue = { ...before, level: "normal", enabled: options.keepMaintenance ? before.enabled : false };
    await allowFrozenWrites("manual-unlock", () =>
      deps.transaction(async (tx) => {
        await deps.save(after, tx);
        await deps.audit(
          {
            targetType: "setting",
            targetId: "global",
            action: MAINTENANCE_UNLOCKED_ACTION,
            before: { maintenance: before },
            after: { maintenance: after },
            metadata: { keepMaintenance: options.keepMaintenance },
          },
          tx,
        );
      }),
    );
    deps.afterWrite();
    deps.log({ scope: "setting", event: "maintenance unlocked", before, after });
    return { changed: true, before, after };
  }

  return { unlockStrictMaintenance };
}
