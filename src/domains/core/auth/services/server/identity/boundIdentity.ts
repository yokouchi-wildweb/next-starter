// src/domains/core/auth/services/server/identity/boundIdentity.ts
//
// 「確かめた身元 → 利用者」の結果の型 BoundIdentity(auth.bindIdentity、D13)。セッションを出す口 establishSession はこれしか受けない。
// 作れるのはこのフォルダの作り手 2 つだけ:
//   - bindVerifiedIdentity: 口 auth で照合した資格から(利用者を引き、失効の境目と認証時刻を比べた後)
//   - trustSystemIdentity: 身元の証しの無い道(デモ)をシステムが信頼して(運ぶ値は強さ不明)
// 型の印(モジュールの外から見えない unique symbol)と、実行の時の印(モジュールの中の WeakSet)の 2 重: 形を真似た物・型の
// キャストで作った物は isBoundIdentity が false になり、establishSession が断る

import type { SessionCarried } from "@/domains/core/auth/entities/session";
import type { User } from "@/domains/core/user/entities";

declare const boundIdentityBrand: unique symbol;

/** 結び付けた利用者(DB の行。秘匿カラム localPassword は null = createCrudService が返す行と同じ形、ハッシュは持たない) */
export type BoundUser = User;

/** 確かめた身元に結び付けた利用者と、セッションが運ぶ値 */
export type BoundIdentity = {
  readonly user: BoundUser;
  readonly carried: SessionCarried;
  /** verified = 口 auth で照合した資格から / system = システムが信頼した(身元の証しなし) */
  readonly trust: "verified" | "system";
  readonly [boundIdentityBrand]: true;
};

const issued = new WeakSet<object>();

/** このフォルダの作り手だけが呼ぶ(index で外に出さない) */
export function makeBoundIdentity(user: BoundUser, carried: SessionCarried, trust: BoundIdentity["trust"]): BoundIdentity {
  const identity = Object.freeze({ user, carried, trust }) as BoundIdentity;
  issued.add(identity);
  return identity;
}

/** 作り手が作った BoundIdentity か(形を真似た物・キャストは false) */
export function isBoundIdentity(value: unknown): value is BoundIdentity {
  return typeof value === "object" && value !== null && issued.has(value);
}
