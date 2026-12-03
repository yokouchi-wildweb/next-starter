// src/domains/core/auth/services/server/identity/trustSystemIdentity.ts
//
// 身元の証しの無い道のセッションを、システムが信頼して出すための作り手(auth.bindIdentity、D13)。今の道はデモのログインだけ。
// 運ぶ値(D105 で必須): 認証時刻 = 今・手段 token(発行済みの印で入った)・身元なし(idn は書かない。身元の無いトークンはデモ isDemo だけが通る)。
// 照合した資格がある道はこれを使わず bindVerifiedIdentity を通す(失効の境目の比べを飛ばさない)

import type { SessionCarried } from "@/domains/core/auth/entities/session";

import { makeBoundIdentity, type BoundIdentity, type BoundUser } from "./boundIdentity";

/** システムが信頼する道(足すときはここに名前を足し、なぜ照合の資格が無いのかを書く) */
export type SystemTrustReason = "demo";

/** システムが信頼して出すセッションの運ぶ値(今・token・身元なし) */
export function systemTrustCarried(nowSeconds: number = Math.floor(Date.now() / 1000)): SessionCarried {
  return { authTime: nowSeconds, methods: ["token"], identity: null };
}

/** 身元の証しの無い利用者をシステムが信頼して結ぶ(呼び手が DB の現在値の行を渡す) */
export function trustSystemIdentity(user: BoundUser, _options: { reason: SystemTrustReason }): BoundIdentity {
  return makeBoundIdentity(user, systemTrustCarried(), "system");
}
