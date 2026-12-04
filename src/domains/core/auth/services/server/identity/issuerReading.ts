// src/domains/core/auth/services/server/identity/issuerReading.ts
//
// 身元の発行元(D4 の issuer)と今の users の古い列 provider_type の間の読み替えのうち、作り手がまだ要る物だけ(02-5 から)。
// 引く・絞る(findByIdentity・listByIssuer・bindVerifiedIdentity)は身元の表 auth_identities を読み、ここを通らない。
// 作り手は 02-6 まで古い列を書く(D29)ので、身元から作る行の provider_type と、提供元のアカウントの provider_type をここが決める。
// - 外部の提供元の身元: LINE = line・Google = google.com・X = twitter.com・ほか oidc(本登録フォームの送信で作る、02-6)
// - Firebase の iss は方法(メール・Google…)をまたいで 1 つなので、発行元と subject だけでは作れない(メールの登録は account の枝)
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

/**
 * 外部の身元から本登録フォームで作る行の provider_type(古い列、D29。読むのは 02-4 の埋め戻し・確かめだけで、身元の行が先に在るので飛ばされる)。
 * LINE = line・Google = google.com・X = twitter.com・ほかの提供元 = oidc。
 * 自前(local)と Firebase の iss は提供元のアカウントを作る枝(account)で作る → 500
 */
export function providerTypeToCreate(issuer: string): UserProviderType {
  if (issuer === LOCAL_AUTH_ISSUER || issuer.startsWith(FIREBASE_ISSUER_PREFIX)) {
    throw new DomainError("自前・Firebase の身元は提供元のアカウントを作る指定(account)で作ってください", { status: 500 });
  }
  const line = lineIssuer();
  if (line !== null && issuer === line) return "line";
  if (issuer === GOOGLE_ISSUER) return "google.com";
  if (issuer === X_ISSUER) return "twitter.com";
  return "oidc";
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
