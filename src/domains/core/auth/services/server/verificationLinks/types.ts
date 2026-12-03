// src/domains/core/auth/services/server/verificationLinks/types.ts
// 確かめのリンクの型(auth.verificationLinks)。種類 = 表 auth_verification_links の kind(signup・reset・email_change)

import type { AuthVerificationLinkKind } from "../../../entities/drizzle";

export type VerificationLinkKind = AuthVerificationLinkKind;

/** 新規登録の入口(D91 (e): /entry の事前登録は同じ流れの値違い)。T69 / T70 が並びを足す */
export const SIGNUP_ENTRIES = ["signup", "entry"] as const;
export type SignupEntry = (typeof SIGNUP_ENTRIES)[number];

/** 新規登録のリンクが運ぶ値(送った時 → 『続ける』、URL に載せない) */
export type SignupLinkContext = {
  entry: SignupEntry;
  /** 登録の後の行き先(同じオリジンの相対パス、無ければ null) */
  destination: string | null;
  /** 招待のコード(紹介の機能が開いている時だけ) */
  invite: string | null;
};

/** 種類ごとに運ぶ値 */
export type VerificationLinkContextOf = {
  signup: SignupLinkContext;
  /** 再設定の後に戻す行き先(同じオリジンの相対パス、無ければ null、D80) */
  reset: { destination: string | null };
  /** メールの変更・登録(本人は表の user_id、宛先 = 新しいアドレス)。使い切った後の行き先(同じオリジンの相対パス、無ければ null) */
  email_change: { destination: string | null };
};

export type IssueLinkInput<K extends VerificationLinkKind = VerificationLinkKind> = {
  kind: K;
  /** 宛先(正規化はこの口がする) */
  email: string;
  /** 宛先の利用者(登録の前は省略) */
  userId?: string | null;
  context: VerificationLinkContextOf[K];
};

/** 使ったリンクから読み出す値 */
export type ConsumedLink<K extends VerificationLinkKind = VerificationLinkKind> = {
  kind: K;
  email: string;
  userId: string | null;
  context: VerificationLinkContextOf[K];
};
