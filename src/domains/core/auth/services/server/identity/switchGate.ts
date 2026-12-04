// src/domains/core/auth/services/server/identity/switchGate.ts
//
// 切り替えを待つ守り(D103): 手順を飛ばして新しい版が出た時に何も書かせない。切り替えの命令(auth:switch、./switchCommand.ts)の
// 成功の記録(task_runs の auth:switch succeeded、止める鍵 auth-switch)が無く、切り替えの前の古い行(身元を持つはずで身元の行の無い利用者、
// 確認の missingIdentity と同じ決まり)が在る間は 503(code auth_switch_pending、メンテと同じ形)。新しいプロジェクト(古い行なし)は待たない。
// - 済んだと分かったら process の間は二度と読まない。待ちの間は呼ばれるたびに読み直す(命令の後、配備し直さずに通る)
// - DB が未設定なら待たない(未設定で落とさない。ログイン自体が別の所で止まる)
// 入口: bindVerifiedIdentity(すべてのログイン・本登録の結び)・資格の操作(credentialOps)・本登録の送信(submitSignup)・接続を足す(addConnectionUse)。
// 起動時の一覧の 1 行は plugs/startupTasks/authSwitchPending.ts。守り(と目印 ./switchGuard.ts)は最後の計画書の区切りで消す

import { isDatabaseConfigured } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";

/** 切り替えの命令の名前と止める鍵(scripts/tasks/switch.ts) */
export const SWITCH_TASK_NAME = "auth:switch";
export const SWITCH_STOP_KEY = "auth-switch";

/** 切り替えを待つ間の誤り(503、メンテと同じ形) */
export class AuthSwitchPendingError extends DomainError {
  constructor() {
    super("ただいまメンテナンス中です。しばらくしてからもう一度お試しください。", { status: 503, code: "auth_switch_pending" });
    this.name = "AuthSwitchPendingError";
  }
}

export type SwitchGateDeps = {
  databaseConfigured: () => boolean;
  /** 切り替えの命令の成功の記録が在るか */
  hasSuccessRecord: () => Promise<boolean>;
  /** 切り替えの前の古い行が在るか */
  hasLegacyUsers: () => Promise<boolean>;
};

export function createSwitchGate(deps: SwitchGateDeps) {
  let done = false;

  /** 切り替えが済んだか(済み = 成功の記録が在る、または古い行が無い。済んだら以後読まない) */
  async function isSwitchDone(): Promise<boolean> {
    if (done) return true;
    if (!deps.databaseConfigured()) return true;
    if ((await deps.hasSuccessRecord()) || !(await deps.hasLegacyUsers())) done = true;
    return done;
  }

  /** 済んでいなければ 503(何も書く前に呼ぶ) */
  async function assertSwitchDone(): Promise<void> {
    if (!(await isSwitchDone())) throw new AuthSwitchPendingError();
  }

  return { isSwitchDone, assertSwitchDone };
}

/** 本物の束(読む物は呼ばれた時に読む: 入口の多くがこの守りを読むので、読み込みの輪と重さを持ち込まない) */
export const { isSwitchDone, assertSwitchDone } = createSwitchGate({
  databaseConfigured: () => isDatabaseConfigured(),
  hasSuccessRecord: async () => {
    const { findKeyHolders } = await import("@/domains/core/taskRun/services/server");
    return (await findKeyHolders([SWITCH_STOP_KEY])).some((run) => run.name === SWITCH_TASK_NAME && run.status === "succeeded");
  },
  hasLegacyUsers: async () => {
    const { hasUserWithoutIdentity } = await import("./backfill/check");
    return hasUserWithoutIdentity();
  },
});
