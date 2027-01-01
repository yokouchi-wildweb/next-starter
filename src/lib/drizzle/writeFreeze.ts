// src/lib/drizzle/writeFreeze.ts — 書き込みの凍結の範囲(D61 (1)(3)): メンテの厳しい段で、db の書き込みを SQL を送る前に断る
// - 段は外から渡る: 入口(routeFactory・cron の口・pnpm task)が段を 1 回読み、runWithWriteFreeze({ strict }, fn) で包む。
//   範囲の外(包まない入口)は凍結しない = 今どおり。lib は domain も config も読まない
// - 許す書き手は 3 つだけ: 「いつも通す」経路・人が解く 1 つの命令・厳しい段の中で流す Firebase のパスワードの持ち込み(allowFrozenWrites)
// - 失ってよい書き込み(既読・端末の最終の利用・閲覧の記録・回数制限の記録)は runLossyWrite: 凍結中は呼ばずに飛ばして記録 1 行
// 断る所(組み立て型の呼び出し・executeWrite・読み取り専用の取引)は ./writeGuard.ts

import { AsyncLocalStorage } from "node:async_hooks";

/** 凍結中も書いてよい書き手(D61 (1)): この 3 つのほかに凍結を抜ける道は無い */
export type FrozenWriteAllowance = "always-route" | "manual-unlock" | "firebase-password-import";

/** 凍結中に断った書き込みの口 */
export type FrozenWriteOperation = "insert" | "update" | "delete" | "refreshMaterializedView" | "executeWrite" | "execute";

/** noted = この範囲で記録を出した書き手(範囲の中で何度開いても記録は書き手ごとに 1 行) */
type FreezeStore = { strict: boolean; allowed: FrozenWriteAllowance | null; noted: Set<FrozenWriteAllowance> };

const freezeStore = new AsyncLocalStorage<FreezeStore>();

/** 凍結中の書き込みを断った誤り(SQL は送っていない。execute の書き込みは PostgreSQL の読み取り専用の取引が断った物)。routeFactory が 503 に写す */
export class WriteFrozenError extends Error {
  readonly code = "write_frozen";
  readonly operation: FrozenWriteOperation;

  constructor(operation: FrozenWriteOperation, options?: { cause?: unknown }) {
    super(`メンテナンスの厳しい段のため書き込み(${operation})を断った(D61)`, options);
    this.name = "WriteFrozenError";
    this.operation = operation;
  }
}

/**
 * 段を渡して fn を流す。strict true の間、fn の中の db の書き込みは SQL を送る前に WriteFrozenError(allowFrozenWrites の中を除く)。
 * 入口が段を 1 回読んで包む(要求の途中で段が変わっても、その要求は始めの段のまま)
 */
export function runWithWriteFreeze<T>(state: { strict: boolean }, fn: () => T): T {
  return freezeStore.run({ strict: state.strict, allowed: null, noted: new Set() }, fn);
}

/**
 * 凍結中も書いてよい書き手の範囲で fn を流す(記録は凍結の範囲と書き手ごとに 1 行)。凍結していなければそのまま流す。
 * 取引の外側で包む: 凍結中に開いた取引は読み取り専用のままで、中で包んでも書けない
 */
export function allowFrozenWrites<T>(writer: FrozenWriteAllowance, fn: () => T): T {
  const current = freezeStore.getStore();
  if (!current?.strict) return fn();
  if (!current.noted.has(writer)) {
    current.noted.add(writer);
    console.warn(JSON.stringify({ event: "frozen write allowed", lib: "drizzle", writer }));
  }
  return freezeStore.run({ strict: true, allowed: writer, noted: current.noted }, fn);
}

/** いま凍結中か(厳しい段の範囲の中で、許す書き手の範囲の外) */
export function isWriteFrozen(): boolean {
  const current = freezeStore.getStore();
  return !!current?.strict && current.allowed === null;
}

/**
 * いま厳しい段の範囲の中か(許す書き手の範囲の中でも true)。読むだけ: 「いつも通す」経路が、厳しい段では記録だけして処理を後に回す時に見る
 */
export function isFreezeStrict(): boolean {
  return !!freezeStore.getStore()?.strict;
}

/**
 * 失ってよい書き込み(D61 (3))。凍結中は fn を呼ばずに undefined を返し、記録 1 行 {"event":"lossy write skipped","lib":"drizzle","label"}。
 * ほかは fn の答えをそのまま返す。飛ばした時の意味(回数制限なら数えない等)は呼び手が決める
 */
export async function runLossyWrite<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
  if (isWriteFrozen()) {
    console.warn(JSON.stringify({ event: "lossy write skipped", lib: "drizzle", label }));
    return undefined;
  }
  return fn();
}

/** PostgreSQL の「読み取り専用の取引で書いた」(SQLSTATE 25006)の誤りそのもの。drizzle の包み(DrizzleQueryError の cause)の中も見る。無ければ null */
export function readOnlyTransactionErrorOf(error: unknown): Error | null {
  for (let current: unknown = error, depth = 0; current && depth < 3; current = (current as { cause?: unknown }).cause, depth++) {
    if ((current as { code?: unknown }).code === "25006") return current as Error;
  }
  return null;
}
