// src/domains/core/auth/services/server/identity/trustSystemIdentity.ts
//
// 身元の証しの無い道のセッションを、システムが信頼して出すための作り手(auth.bindIdentity、D13)。今の道はデモのログインだけ。
// 運ぶ値は強さ不明(UNKNOWN_CARRIED: 認証時刻・手段・身元なし = 段上げの条件を満たさない、idn も書かない)。
// 照合した資格がある道はこれを使わず bindVerifiedIdentity を通す(失効の境目の比べを飛ばさない)

import { UNKNOWN_CARRIED } from "@/domains/core/auth/entities/session";

import { makeBoundIdentity, type BoundIdentity, type BoundUser } from "./boundIdentity";

/** システムが信頼する道(足すときはここに名前を足し、なぜ照合の資格が無いのかを書く) */
export type SystemTrustReason = "demo";

/** 身元の証しの無い利用者をシステムが信頼して結ぶ(呼び手が DB の現在値の行を渡す) */
export function trustSystemIdentity(user: BoundUser, _options: { reason: SystemTrustReason }): BoundIdentity {
  return makeBoundIdentity(user, UNKNOWN_CARRIED, "system");
}
