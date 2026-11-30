// src/domains/core/auth/services/server/identity/bindVerifiedIdentity.ts
//
// 口 auth で照合した資格(VerifiedCredential)を利用者に結び付ける 1 つの関数(auth.bindIdentity、D13)。
// ログイン・本登録・仮登録・メールのリンク・loginMethods の項目が全部ここを通る(付け替えは発行する所の側)。
// - 利用者を引く: 今は providerType + providerUid(= 照合した accountId)。居なければ null(404・400・作るは呼び手が決める)
// - 失効の境目: 居れば認証時刻 authTime を users.sessions_invalidated_at と比べる。境目があって authTime が前・無いなら 401
//   (../session/invalidationBoundary.ts の assertAuthenticatedAfterInvalidation。今までの firebaseSession・registration と同じ)
// - 状態の分岐はしない: セッションを出す establishSession が assertSessionStatus で行う(登録の流れは pending の利用者を結ぶ)
// - 運ぶ値 = 照合した資格の時刻・手段・身元(iss と accountId)

import type { UserProviderType } from "@/domains/core/user/types";
import { userService } from "@/domains/core/user/services/server/userService";
import type { VerifiedCredential } from "@/lib/authBackend/server";

import { assertAuthenticatedAfterInvalidation } from "../session/invalidationBoundary";
import { carriedOfVerifiedCredential } from "../session/sessionToken";
import { makeBoundIdentity, type BoundIdentity } from "./boundIdentity";

export type BindVerifiedIdentityOptions = {
  /** 利用者を引く providerType(今の users の provider_type) */
  providerType: UserProviderType;
};

/** 照合した資格を利用者に結び付ける。居なければ null、失効の境目より前の認証なら 401 */
export async function bindVerifiedIdentity(
  verified: VerifiedCredential,
  { providerType }: BindVerifiedIdentityOptions,
): Promise<BoundIdentity | null> {
  const found = await userService.findByProvider(providerType, verified.accountId);
  if (!found) return null;

  assertAuthenticatedAfterInvalidation({ auth_time: verified.authTime ?? undefined }, found);

  // 秘匿カラムは null にして持つ(createCrudService の戻り値と同じ形。ハッシュを結んだ身元に残さない)
  const user = { ...found, localPassword: null };
  return makeBoundIdentity(user, carriedOfVerifiedCredential(verified), "verified");
}
