// src/domains/core/auth/services/server/outboxScope.ts
//
// auth が送り箱(core/outbox)を読む唯一のファイル。auth は常設、送り箱は閉じうる機能 outbox(D22・D53)なので、読む前に門番で確かめる。
// 送り箱を開く条件(D58 (5)) = 外部の提供元を土台に選んだ(選ぶと生成が outbox を求める)、または鍵を保存する用途を使う。
// - 開: 送り箱の withOutbox・enqueueOutbox・kickOutbox そのまま(業務の更新と同じ取引で積み、コミットの後に 1 回押す)
// - 閉: 取引はふつうの db.transaction。積む物が無い道(ログインだけのつながり・自前の基底のセッションの失効)はそのまま動き、
//   積もうとしたら OutboxClosedError(開く条件が破れた設定 = 鍵を保存する用途を閉じた送り箱で使った)。押す物は無い
// 呼び手: connections/addUse・removeUse、sessionInvalidation、plugs/userLifecycle の 3 つの項目(項目は送り箱を直に読まない)
// - enqueueInTxIfOpen: 開く条件(D58 (5))の外の副作用(物理削除のカスタムトークンのアカウントの削除)。閉なら積まずに null

import { gate } from "@/featureGate";
import { enqueueOutbox, kickOutbox, withOutbox, type OutboxEnqueueInput, type OutboxEnqueueResult } from "@/domains/core/outbox/services/server";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

/** 送り箱が閉じているのに積もうとした(D58 (5) の開く条件が破れた設定) */
export class OutboxClosedError extends Error {
  constructor(readonly kind: string) {
    super(`送り箱(機能 outbox)が閉じているので ${kind} を積めない。鍵を保存する用途・外部の提供元の基底を使うなら outbox を開く(D58 (5))`);
    this.name = "OutboxClosedError";
  }
}

export type OutboxEnqueue = (input: OutboxEnqueueInput) => Promise<OutboxEnqueueResult>;

const refuse: OutboxEnqueue = async (input) => {
  throw new OutboxClosedError(input.kind);
};

/** 1 つの取引で fn を回す。送り箱が開なら積んだ行をコミットの後に押す、閉なら積むと OutboxClosedError */
export function runWithOutbox<T>(fn: (scope: { tx: DbTransaction; enqueue: OutboxEnqueue }) => Promise<T>): Promise<T> {
  if (gate.enabled("outbox")) return withOutbox(fn);
  return db.transaction((tx) => fn({ tx, enqueue: refuse }));
}

/** 呼び手の取引の中で 1 行積む(節目の項目)。閉なら OutboxClosedError */
export function enqueueInTx(tx: DbTransaction, input: OutboxEnqueueInput): Promise<OutboxEnqueueResult> {
  if (!gate.enabled("outbox")) return refuse(input);
  return enqueueOutbox(tx, input);
}

/** 呼び手の取引の中で 1 行積む。送り箱が閉なら積まずに null(開く条件の外の副作用: 呼び手が記録して先へ進む) */
export function enqueueInTxIfOpen(tx: DbTransaction, input: OutboxEnqueueInput): Promise<OutboxEnqueueResult | null> {
  if (!gate.enabled("outbox")) return Promise.resolve(null);
  return enqueueOutbox(tx, input);
}

/** 積んだ行をコミットの後に押す(投げない・待たない。保証は定期処理 outbox-dispatch)。閉なら積んだ行は無い */
export function kickQueued(ids: readonly string[]): void {
  if (ids.length === 0 || !gate.enabled("outbox")) return;
  kickOutbox([...ids]);
}
