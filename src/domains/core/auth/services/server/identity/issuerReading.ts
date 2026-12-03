// src/domains/core/auth/services/server/identity/issuerReading.ts
//
// 身元の発行元(D4 の issuer: 照合したトークンの iss そのもの / 自前 "local")→ 今の users の provider_type の読み替え。
// auth の中のただ 1 か所(findByIdentity・createWithIdentity・listByIssuer・bindVerifiedIdentity が使う)。呼び手に providerType を渡させない。
// 今の列(provider_type・provider_uid)のための物で、身元の表(auth_identities、K3)に移ればこのファイルごと消える。
// - Firebase の iss(https://securetoken.google.com/<projectId>)は方法(メール・Google…)をまたいで 1 つ = Firebase が持つ provider_type 全部。
//   uid は Firebase の中で一意なので、引くのは並びのどれか。作るときは 1 つに決まらないので断る(Firebase の登録は registerFromAuth)
// - LINE の iss(https://access.line.me)= line。範囲を足した字面は S6 の LINE の項目が宣言して狭める
// - 知らない発行元は 500(今の列に置き場が無い。足すなら上流へ)

import { authBackendStatus, LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import { GOOGLE_ISSUER as GOOGLE_PROVIDER_ISSUER } from "@/lib/google";
import { LINE_LOGIN_ISSUER } from "@/lib/line";
import { X_ISSUER as X_PROVIDER_ISSUER } from "@/lib/x";
import type { UserProviderType } from "@/domains/core/user/types";
import { DomainError } from "@/lib/errors";

/** Firebase Auth の ID トークンの iss の頭(後ろは projectId) */
export const FIREBASE_ISSUER_PREFIX = "https://securetoken.google.com/";
// 提供元の発行元は提供元の項目(lib の connectionProviders の項目)の定数 1 つ: ログインと 02-4 の埋め戻しが同じ値を読む
/** LINE ログインの ID トークンの iss */
export const LINE_ISSUER = LINE_LOGIN_ISSUER;
/** Google の身元の発行元(身元の表の埋め戻しが Firebase の providerData の rawId で作る Google の身元も同じ、D102) */
export const GOOGLE_ISSUER = GOOGLE_PROVIDER_ISSUER;
/** X の身元の発行元(X は ID トークンを持たないので、X の項目が宣言する変わらない字面) */
export const X_ISSUER = X_PROVIDER_ISSUER;

/** Firebase Auth が持つ身元の provider_type(uid は Firebase の uid) */
export const FIREBASE_PROVIDER_TYPES = [
  "email",
  "google.com",
  "yahoo.com",
  "github",
  "apple",
  "microsoft",
  "facebook.com",
  "twitter.com",
  "oidc",
  "saml",
  "custom",
] as const satisfies readonly UserProviderType[];

const isFirebaseIssuer = (issuer: string) => issuer.startsWith(FIREBASE_ISSUER_PREFIX) && issuer.length > FIREBASE_ISSUER_PREFIX.length;

/** その発行元の身元が今の列で取りうる provider_type の並び。知らない発行元は 500 */
export function providerTypesOfIssuer(issuer: string): readonly UserProviderType[] {
  if (issuer === LOCAL_AUTH_ISSUER) return ["local"];
  if (isFirebaseIssuer(issuer)) return FIREBASE_PROVIDER_TYPES;
  if (issuer === LINE_ISSUER) return ["line"];
  throw new DomainError(`この身元の発行元は扱えません: ${issuer}`, { status: 500 });
}

/**
 * 発行元と subject だけから行を作るときの provider_type(1 つに決まる発行元だけ)。
 * - Firebase: 方法が 1 つに決まらないので 500(Firebase の登録は registerFromAuth。K3 で外す)
 * - local: 自前の身元はハッシュを持つ資格なので、提供元のアカウントを作る枝(account)だけで作る → 500
 */
export function providerTypeToCreate(issuer: string): UserProviderType {
  if (issuer === LOCAL_AUTH_ISSUER) {
    throw new DomainError("自前の身元は提供元のアカウントを作る指定(account)で作ってください", { status: 500 });
  }
  const types = providerTypesOfIssuer(issuer);
  if (types.length !== 1) {
    throw new DomainError("この発行元の身元は発行元と subject だけでは作れません(今の列では方法が決まらない。K3 で外す)", { status: 500 });
  }
  return types[0];
}

/** 選んだ口 auth の実装が作るアカウントの provider_type(firebase = メールとパスワード、local = 自前) */
export function accountProviderType(): UserProviderType {
  switch (authBackendStatus.selected) {
    case "firebase":
      return "email";
    case "local":
      return "local";
    default:
      throw new DomainError(`口 auth の実装 ${authBackendStatus.selected} のアカウントは今の列に置けません`, { status: 500 });
  }
}
