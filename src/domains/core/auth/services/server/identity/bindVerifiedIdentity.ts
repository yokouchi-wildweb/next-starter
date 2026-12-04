// src/domains/core/auth/services/server/identity/bindVerifiedIdentity.ts
//
// 口 auth で照合した資格(VerifiedCredential)を利用者に結び付ける 1 つの関数(auth.bindIdentity、D13 D100)。
// ログイン・本登録・仮登録・提供元の項目でのログインが全部ここを通る(付け替えは発行する所の側)。
// - 利用者を引く: 身元(iss = issuer、accountId = subject)で身元の表 auth_identities(./findByIdentity.ts)。
//   居なければ null(404・400・作るは呼び手が決める)
// - login の許可(D54 (5) D100): 身元は在るが用途 login の許可が無い = セッションを出さない(LoginGrantMissingError、403。
//   通知だけ・API だけでつないだ身元でログインさせない)。呼び手は案内のコードに替える
// - 失効の境目: 居れば認証時刻 authTime を users.sessions_invalidated_at と比べる。境目があって authTime が前・無いなら 401
//   (../session/invalidationBoundary.ts の assertAuthenticatedAfterInvalidation)
// - 状態の分岐はしない: セッションを出す establishSession が assertSessionStatus で行う(登録の流れは pending の利用者を結ぶ)
// - 運ぶ値 = 照合した資格の時刻・手段・身元(iss と accountId)
// - 切り替えを待つ守り(D103、./switchGate.ts): 切り替えの成功の記録が無く古い行が在る間は、引く前に 503 auth_switch_pending

import type { VerifiedCredential } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

import { findGrant, LOGIN_USE } from "../connections/store";
import { assertAuthenticatedAfterInvalidation } from "../session/invalidationBoundary";
import { carriedOfVerifiedCredential } from "../session/sessionToken";
import { makeBoundIdentity, type BoundIdentity } from "./boundIdentity";
import { findIdentityWithUser } from "./findByIdentity";
import { assertSwitchDone } from "./switchGate";

/** 身元は在るが用途 login の許可が無い(D54 (5): セッションを出さず案内) */
export class LoginGrantMissingError extends DomainError {
  constructor() {
    super("この外部アカウントはログインに使えません。ログインの後に設定からログインの方法として足してください", { status: 403 });
    this.name = "LoginGrantMissingError";
  }
}

/** 照合した資格を利用者に結び付ける。居なければ null、login の許可が無ければ 403、失効の境目より前の認証なら 401 */
export async function bindVerifiedIdentity(verified: VerifiedCredential): Promise<BoundIdentity | null> {
  await assertSwitchDone();
  // 秘匿カラムは findIdentityWithUser が null にして返す(createCrudService の戻り値と同じ形。ハッシュを結んだ身元に残さない)
  const found = await findIdentityWithUser({ issuer: verified.issuer, subject: verified.accountId });
  if (!found) return null;
  if (!(await findGrant(found.identityId, LOGIN_USE))) throw new LoginGrantMissingError();

  assertAuthenticatedAfterInvalidation({ auth_time: verified.authTime ?? undefined }, found.user);

  return makeBoundIdentity(found.user, carriedOfVerifiedCredential(verified), "verified");
}
