// src/domains/core/auth/types/identityLifecycle.ts
// 身元の節目の受け口 identityLifecycle の項目と出来事の型(auth.identityLifecycle、D15(c))。項目 = <ドメイン>/plugs/identityLifecycle/<名前>.ts の export const item。
// 項目の形は利用者の節目 userLifecycle と同じ(tx の段は同じ TX、required の既定 true、任意は savepoint、afterCommit は一番外のコミットの後)。
// 走らせ手: services/server/identity/lifecycle/(runIdentityLifecycle)

import type { DbTransaction } from "@/lib/crud/server";

/** どの節目の出来事にもある欄(身元 = D4 の issuer と subject) */
export type IdentityLifecycleEventBase = {
  userId: string;
  isDemo: boolean;
  /** 身元の発行元(照合したトークンの iss そのもの / 自前 "local") */
  issuer: string;
  /** その発行元の中の利用者の id */
  subject: string;
};

/** 節目ごとの出来事 */
export type IdentityLifecycleEvents = {
  /** 身元を利用者に結んだ後(今は createWithIdentity の身元の枝で利用者を新しく作った時) */
  linked: IdentityLifecycleEventBase;
  /** 身元を利用者から外した後(今の列には外す道が無い。身元の表 K3 で走る) */
  unlinked: IdentityLifecycleEventBase;
};

export type IdentityLifecycleMilestone = keyof IdentityLifecycleEvents;

/**
 * 1 つの節目での処理の 2 段
 * - tx: 同じ TX の中(派生の行・同じ DB の付帯データ。外部への副作用は enqueueOutbox に積むだけ)
 * - afterCommit: 一番外のコミットの後、tx なし(失ってよい物だけ)。失敗は記録して続ける
 */
export type IdentityLifecycleStage<E> = {
  tx?: (event: E, tx: DbTransaction) => Promise<void>;
  afterCommit?: (event: E) => Promise<void>;
};

/** 受け口 identityLifecycle の項目 */
export type IdentityLifecycleItem = {
  /** 既定 true: tx の段で投げると TX ごと戻る。false: 項目ごとの savepoint で包み、失敗はそこだけ戻して記録し続ける */
  required?: boolean;
  /** 閉じたドメインの項目は false を返す(省略 = 常に走る。受け口は門番を掛けずに読む) */
  enabled?: () => boolean;
} & { [M in IdentityLifecycleMilestone]?: IdentityLifecycleStage<IdentityLifecycleEvents[M]> };
