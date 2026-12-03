// src/domains/core/auth/services/server/identity/issuerReading.ts
//
// 身元の発行元(D4 の issuer)と今の users の古い列 provider_type の間の読み替えのうち、作り手がまだ要る物だけ(02-5 から)。
// 引く・絞る(findByIdentity・listByIssuer・bindVerifiedIdentity)は身元の表 auth_identities を読み、ここを通らない。
// 作り手は 02-6 まで古い列を書く(D29)ので、身元から作る行の provider_type と、提供元のアカウントの provider_type をここが決める。
// - LINE の身元(lineIssuer() = 提供者の範囲つきの字面)= line。ほかの提供元の身元(Google・X)から行は作らない(02-6 の登録の流れ)
// - Firebase の iss は方法(メール・Google…)をまたいで 1 つなので、発行元と subject だけでは作れない(Firebase の登録は registerFromAuth)
// - 自前(local)はハッシュを持つ資格なので、提供元のアカウントを作る枝(account)だけで作る
// 古い列と一緒に消える(02-10)

import { authBackendStatus, LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import { GOOGLE_ISSUER as GOOGLE_PROVIDER_ISSUER } from "@/lib/google";
import { lineIssuer } from "@/lib/line";
import { X_ISSUER as X_PROVIDER_ISSUER } from "@/lib/x";
import type { UserProviderType } from "@/domains/core/user/types";
import { DomainError } from "@/lib/errors";

/** Firebase Auth の ID トークンの iss の頭(後ろは projectId) */
export const FIREBASE_ISSUER_PREFIX = "https://securetoken.google.com/";
// 提供元の発行元は提供元の項目(lib の connectionProviders の項目)の定数・関数 1 つ: ログインと 02-4 の埋め戻しが同じ値を読む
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

/** 発行元と subject だけから行を作れる発行元か(今は LINE だけ。ほかの新規は 02-6 の登録の流れ) */
export function canCreateFromIssuer(issuer: string): boolean {
  const line = lineIssuer();
  return line !== null && issuer === line;
}

/**
 * 発行元と subject だけから行を作るときの provider_type(古い列、D29)。作れるのは LINE だけ。
 * - local: 提供元のアカウントを作る指定(account)で作る → 500
 * - ほか(Firebase・Google・X …): 発行元と subject だけでは作らない → 500(呼び手は canCreateFromIssuer で先に分ける)
 */
export function providerTypeToCreate(issuer: string): UserProviderType {
  if (issuer === LOCAL_AUTH_ISSUER) {
    throw new DomainError("自前の身元は提供元のアカウントを作る指定(account)で作ってください", { status: 500 });
  }
  if (canCreateFromIssuer(issuer)) return "line";
  throw new DomainError(`この発行元の身元からは利用者を作れません: ${issuer}`, { status: 500 });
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
