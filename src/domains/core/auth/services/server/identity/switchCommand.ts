// src/domains/core/auth/services/server/identity/switchCommand.ts
//
// 切り替えの命令(D61 (2)・D19・D91 (e)・D103)。pnpm task auth:switch が呼ぶ。段ごとに 1 行の記録 {"scope":"auth-switch","step":…} を出す:
//   1. start    開始の確かめ(何も書かない): 配備先ごとに /api/health の guards.authSwitch が守りの番号(./switchGuard.ts)以上・
//               メンテの設定がコードで持つキーでない(書ける)・バックアップの段の check(行き先・道具)。1 つでも欠ければ TaskNotStartedError。
//               続けて仮の行を消させない外部キー(./pendingBlockers.ts、D153)。1 件でもあれば blocked(段を上げず何も書かない)
//   2. raise    メンテを厳しい段に上げる(前の値を覚える。厳しい段で書けるのはこの命令と "always" の経路だけ)
//   3. drain    配備先の要求の時間の上限(authConfig.switch.drainSeconds)+ 設定の読みのメモの期限だけ待つ(走っている要求を流し切る)
//   4. backup   バックアップの段(@/lib/task/node の差替点 taskBackup。上流の既定 = pg_dump で切り替えの表を --backup-to へ)
//   5. backfill 埋め戻し(./backfill、締切つき)。締切で止まれば incomplete(段を戻して終わる。同じ命令で始めからやり直す: 埋め戻しは打ち直せる)
//   6. check    確かめ(読むだけ)。1 件でもあれば stopped: 仮の行は消さず成功の記録も無い(呼び手は一覧を出して失敗にする)
//   7. pending  直前にもう一度、消させない外部キー(厳しい段の下で確定)。1 件でもあれば blocked(何も消さず成功の記録も無い)。
//               無ければ仮の行を消す(./pendingRows.ts)
//   8. emails   保存済みの users.email を normalizeEmail の形に書き直す(D93「小文字にそろえた後に部分一意」。確かめの emailCollisions 0 の後なので
//               ぶつからない。user の userService.normalizeStoredEmails)
//   9. 成功 = 呼び手のタスクが成功で終わる(ランナーの実行の記録 task_runs の auth:switch succeeded と結果の数が成功の記録、D103)
//   finally lower: 上げた段を前の値に戻す(成功・確かめで止めた・incomplete・途中の誤りのどれでも)
// 全体を allowFrozenWrites("switch-command") の中で流す(取引を開く前に。凍結中に開いた取引は読み取り専用のまま)。
// 依存は createSwitchCommand に渡す(単体テストは偽物、本物の束は runSwitchCommand)。
// 試し走り(createSwitchDryRun / runSwitchDryRun、--dry-run): 止める物の一覧と消す仮の行の数だけ(読むだけ。守り・段・待ち・バックアップ・埋め戻し・削除なし)

import { authConfig } from "@/domains/core/auth/config";
import { settingService } from "@/domains/core/setting/services/server/settingService";
import { userService } from "@/domains/core/user/services/server/userService";
import type { NormalizeStoredEmailsResult } from "@/domains/core/user/services/server/normalizeStoredEmails";
import { createDeadline } from "@/lib/cron";
import { allowFrozenWrites } from "@/lib/drizzle";
import { TaskNotStartedError, type TaskBackup, type TaskBackupResult } from "@/lib/task";
import { taskBackup } from "@/lib/task/node";

import { runIdentityBackfill, runIdentityCheck, SWITCH_TABLES, type BackfillResult, type IdentityCheckReport } from "./backfill";
import { tableExists } from "./backfill/tables";
import { countPendingUsers, findPendingBlockers, type PendingBlockersReport } from "./pendingBlockers";
import { deletePendingUsers, type PendingDeleteResult } from "./pendingRows";
import { AUTH_SWITCH_GUARD, readDeployedGuard, type DeployedGuard } from "./switchGuard";

/** 命令の名前(バックアップ・誤りの文に出す) */
export const SWITCH_LABEL = "auth:switch";

/** 1 回の実行の締切の既定(運用者が流す CLI。埋め戻しと仮の行の削除で共有する) */
export const DEFAULT_SWITCH_BUDGET_MS = 6 * 60 * 60_000;

export type SwitchStep = "start" | "blockers" | "raise" | "drain" | "backup" | "backfill" | "check" | "pending" | "emails" | "lower";

export type SwitchCommandResult =
  | { status: "succeeded"; guards: DeployedGuard[]; backup: TaskBackupResult; backfill: BackfillResult; check: IdentityCheckReport; pending: PendingDeleteResult; emails: NormalizeStoredEmailsResult }
  | { status: "stopped"; guards: DeployedGuard[]; backup: TaskBackupResult; backfill: BackfillResult; check: IdentityCheckReport }
  | { status: "incomplete"; guards: DeployedGuard[]; backup: TaskBackupResult; backfill: BackfillResult; check: IdentityCheckReport | null; pending: PendingDeleteResult | null }
  /** 仮の行を消させない外部キーの行がある: at start = 何も書いていない(段も上げていない)、at pending = 写した後・何も消していない(段は戻した) */
  | { status: "blocked"; at: "start"; guards: DeployedGuard[]; blockers: PendingBlockersReport }
  | { status: "blocked"; at: "pending"; guards: DeployedGuard[]; backup: TaskBackupResult; backfill: BackfillResult; check: IdentityCheckReport; blockers: PendingBlockersReport };

/** メンテの前の値(覚えて戻すだけ。形は setting の物) */
type MaintenanceSnapshot = unknown;

export type SwitchCommandDeps = {
  /** 守りを確かめる配備先(1 つ以上) */
  appUrls: readonly string[];
  readGuard: (url: string) => Promise<DeployedGuard>;
  /** メンテの設定を書けるか(コードで持つキーなら false) */
  maintenanceWritable: () => boolean;
  raiseStrict: () => Promise<{ previous: MaintenanceSnapshot; visibleAfterMs: number }>;
  restore: (previous: MaintenanceSnapshot) => Promise<void>;
  drainMs: number;
  sleep: (ms: number) => Promise<void>;
  backup: TaskBackup;
  /** タスクの引数(バックアップの実装が読む) */
  args: readonly string[];
  /** バックアップする表(在る物だけ) */
  backupTables: () => Promise<string[]>;
  backfill: (deadline: Date) => Promise<BackfillResult>;
  check: () => Promise<IdentityCheckReport>;
  /** 仮の行を消させない外部キーの行(読むだけ) */
  findBlockers: () => Promise<PendingBlockersReport>;
  deletePending: (deadline: Date) => Promise<PendingDeleteResult>;
  /** 保存済みのメールを正規化の形に(確かめが通った後) */
  normalizeEmails: () => Promise<NormalizeStoredEmailsResult>;
  budgetMs: number;
  log: (step: SwitchStep, payload: Record<string, unknown>) => void;
};

export function createSwitchCommand(deps: SwitchCommandDeps) {
  return async function runSwitch(): Promise<SwitchCommandResult> {
    // 1. 開始の確かめ(何も書かない)
    if (deps.appUrls.length === 0) throw new TaskNotStartedError(`${SWITCH_LABEL}: 守りを確かめる配備先がありません(--app-url=<URL> か APP_BASE_URL)`);
    const guards = await Promise.all(deps.appUrls.map((url) => deps.readGuard(url)));
    const unguarded = guards.filter((g) => g.guard === null || g.guard < AUTH_SWITCH_GUARD);
    deps.log("start", { guards, required: AUTH_SWITCH_GUARD, ok: unguarded.length === 0 });
    if (unguarded.length > 0) {
      throw new TaskNotStartedError(
        `${SWITCH_LABEL}: 守り(guards.authSwitch >= ${AUTH_SWITCH_GUARD})の入った版が配備されていません: ${unguarded.map((g) => `${g.url} (${g.error ?? `guard ${g.guard}`})`).join(", ")}`,
      );
    }
    if (!deps.maintenanceWritable()) {
      throw new TaskNotStartedError(`${SWITCH_LABEL}: メンテの設定(maintenance)をコードで持っているため段を上げられません(setting の codeValues から外してください)`);
    }
    const tables = await deps.backupTables();
    const backupInput = { label: SWITCH_LABEL, tables, args: deps.args };
    await deps.backup.check(backupInput);
    const early = await deps.findBlockers();
    deps.log("blockers", { at: "start", ...early });
    if (early.blockers.length > 0) return { status: "blocked", at: "start", guards, blockers: early };
    const deadline = createDeadline(deps.budgetMs);

    // 2. 厳しい段に上げる(ここから先はどの終わり方でも段を戻す)
    const { previous, visibleAfterMs } = await deps.raiseStrict();
    deps.log("raise", { level: "strict", visibleAfterMs });
    try {
      // 3. 走っている要求を流し切る
      const waitMs = deps.drainMs + visibleAfterMs;
      deps.log("drain", { waitMs });
      await deps.sleep(waitMs);

      // 4. バックアップ
      const backup = await deps.backup.run(backupInput);
      deps.log("backup", backup);

      // 5. 埋め戻し
      const backfill = await deps.backfill(deadline);
      deps.log("backfill", { incomplete: backfill.incomplete, stoppedAt: backfill.stoppedAt, stages: backfill.stages, userSkips: backfill.userSkips, googleMissing: backfill.googleMissing });
      if (backfill.incomplete) return { status: "incomplete", guards, backup, backfill, check: null, pending: null };

      // 6. 確かめ(読むだけ)。1 件でもあれば仮の行は消さない
      const check = await deps.check();
      deps.log("check", { ok: check.ok });
      if (!check.ok) return { status: "stopped", guards, backup, backfill, check };

      // 7. 直前にもう一度確かめ(1 件でもあれば何も消さない)、仮の行を消す
      const blockers = await deps.findBlockers();
      deps.log("blockers", { at: "pending", ...blockers });
      if (blockers.blockers.length > 0) return { status: "blocked", at: "pending", guards, backup, backfill, check, blockers };
      const pending = await deps.deletePending(deadline);
      deps.log("pending", { ...pending });
      if (pending.incomplete) return { status: "incomplete", guards, backup, backfill, check, pending };

      // 8. 保存済みのメールを正規化の形に(確かめの emailCollisions 0 の後)
      const emails = await deps.normalizeEmails();
      deps.log("emails", { ...emails });

      return { status: "succeeded", guards, backup, backfill, check, pending, emails };
    } finally {
      // 段を戻す(前の値)。戻せなければ投げる: 厳しい段のまま残ったことを運用者に知らせる
      try {
        await deps.restore(previous);
        deps.log("lower", { restored: true });
      } catch (error) {
        deps.log("lower", { restored: false, error: error instanceof Error ? error.message : String(error) });
        throw new Error(`${SWITCH_LABEL}: メンテの段を戻せませんでした(厳しい段のまま): ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };
}

/** 本物の束で流す(pnpm task auth:switch) */
export function runSwitchCommand(options: { args: readonly string[]; appUrls: readonly string[]; budgetMs?: number }): Promise<SwitchCommandResult> {
  const run = createSwitchCommand({
    appUrls: options.appUrls,
    readGuard: (url) => readDeployedGuard(url),
    maintenanceWritable: () => !settingService.codeValueKeys.includes("maintenance"),
    raiseStrict: () => settingService.raiseStrictMaintenance(),
    restore: (previous) => settingService.restoreMaintenance(previous as Parameters<typeof settingService.restoreMaintenance>[0]),
    drainMs: authConfig.switch.drainSeconds * 1000,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    backup: taskBackup,
    args: options.args,
    backupTables: async () => {
      const present: string[] = [];
      for (const table of SWITCH_TABLES) if (await tableExists(table)) present.push(table);
      return present;
    },
    backfill: (deadline) => runIdentityBackfill({ budgetMs: Math.max(1, deadline.getTime() - Date.now()) }),
    check: () => runIdentityCheck(),
    findBlockers: () => findPendingBlockers(),
    deletePending: (deadline) => deletePendingUsers(deadline),
    normalizeEmails: () => userService.normalizeStoredEmails(),
    budgetMs: options.budgetMs ?? DEFAULT_SWITCH_BUDGET_MS,
    log: (step, payload) => console.log(JSON.stringify({ scope: "auth-switch", step, ...payload })),
  });
  return allowFrozenWrites("switch-command", run);
}

export type SwitchDryRunResult = { dryRun: true; pending: number; blockers: PendingBlockersReport };

/** 試し走り: 止める物の一覧と消す仮の行の数(読むだけ) */
export function createSwitchDryRun(deps: { findBlockers: () => Promise<PendingBlockersReport>; countPending: () => Promise<number> }) {
  return async function runDryRun(): Promise<SwitchDryRunResult> {
    const [blockers, pending] = await Promise.all([deps.findBlockers(), deps.countPending()]);
    return { dryRun: true, pending, blockers };
  };
}

/** 本物の束で試し走り(pnpm task auth:switch -- --dry-run) */
export function runSwitchDryRun(): Promise<SwitchDryRunResult> {
  return createSwitchDryRun({ findBlockers: () => findPendingBlockers(), countPending: () => countPendingUsers() })();
}
