// src/domains/core/auth/services/server/credentialSummary.ts
//
// 資格の要約(auth.credentialSummary、D14・D15(a)): その利用者がパスワードを持つか・使える方法・本人がマイページで変えられるか。
// 画面は資格の置き場で分けずにこれを読む(useCredentialSummary / useAdminCredentialSummary、GET /api/me/credentials・
// GET /api/admin/user/[userId]/credentials)。身元と資格の表から読む(02-6):
// - 自前の身元にハッシュのある資格 → pwd
// - selfPasswordChange = 本人がマイページで変えられるか = パスワードを持つ(POST /api/me/password/change)
// - ほかの身元の login の許可(外部の提供元・Firebase の外部ログインのアカウント)→ oauth
// - デモの利用者(身元を持たない、サーバーの発行するトークン)→ token
// - loginIssuers = login の許可のある身元の発行元(重なりなし・字面の順)。管理画面の認証の方法の表示に使う
// - 管理者の要約(getAdminCredentialSummary)だけ、自前の資格のロックの状態 lock を足す(管理画面の状態のタブ。ロックは資格の行が持つ、D97)
//   と canSetPassword = 管理者がパスワードを設定できるか(パスワードを持つ人と、以前の土台の人 ./identity/formerAccount.ts)を足す。
//   以前の土台の人は、本人の要約ではパスワードを持たない人(マイページは『パスワードを設定』)
// ハッシュは読むだけで返さない

import { userService } from "@/domains/core/user/services/server/userService";
import { LOCAL_AUTH_ISSUER, type AuthMethod } from "@/lib/authBackend/server";

import { LOGIN_USE, listGrantsOfUser } from "./connections/store";
import { formerAccountOf } from "./identity/formerAccount";
import { localCredentialOf } from "./identity/identityReads";

export type CredentialSummary = {
  /** パスワードの資格を持つか(ハッシュのある自前の資格) */
  hasPassword: boolean;
  /** 使える方法(短い名前、セッションのクレーム amr と同じ語。重なりなし) */
  methods: AuthMethod[];
  /** 本人がマイページの手順でパスワードを変えられるか(パスワードを持つ人。持たない人は『パスワードを設定』) */
  selfPasswordChange: boolean;
  /** ログインに使える身元の発行元(login の許可のある身元、重なりなし・字面の順)。身元を持たない利用者は空 */
  loginIssuers: string[];
};

/** 読んだ事実から要約を作る */
export function summarizeCredentials(facts: {
  isDemo: boolean;
  /** 自前の資格にハッシュがある */
  ownPassword: boolean;
  /** 自前以外の身元に login の許可がある */
  otherLogin: boolean;
}): Omit<CredentialSummary, "loginIssuers"> {
  const methods: AuthMethod[] = [];
  if (facts.ownPassword) methods.push("pwd");
  if (facts.otherLogin) methods.push("oauth");
  if (facts.isDemo) methods.push("token");
  return { hasPassword: facts.ownPassword, methods, selfPasswordChange: facts.ownPassword };
}

/** 利用者の資格の要約。居なければ null */
export async function getCredentialSummary(userId: string): Promise<CredentialSummary | null> {
  const user = await userService.get(userId);
  if (!user) return null;
  const [local, grants] = await Promise.all([localCredentialOf(userId), listGrantsOfUser(userId)]);
  const otherLogin = grants.some((grant) => grant.use === LOGIN_USE && grant.issuer !== LOCAL_AUTH_ISSUER);
  const loginIssuers = [...new Set(grants.filter((grant) => grant.use === LOGIN_USE).map((grant) => grant.issuer))].sort();
  return {
    ...summarizeCredentials({
      isDemo: user.isDemo === true,
      ownPassword: Boolean(local?.credential?.hash),
      otherLogin,
    }),
    loginIssuers,
  };
}

/** 自前の資格のロックの状態(失敗の数・一時のロックの期限・最後の失敗。資格の行の値) */
export type CredentialLockState = {
  failedLoginCount: number;
  lockedUntil: string | null;
  lastFailedLoginAt: string | null;
};

/** 管理者が見る資格の要約 */
export type AdminCredentialSummary = CredentialSummary & {
  /** 自前の資格のロックの状態(自前の資格の無い利用者は null) */
  lock: CredentialLockState | null;
  /** 管理者がパスワードを設定できるか(パスワードを持つ、または以前の土台の人) */
  canSetPassword: boolean;
};

/** 管理者が見る利用者の資格の要約。居なければ null */
export async function getAdminCredentialSummary(userId: string): Promise<AdminCredentialSummary | null> {
  const [summary, local] = await Promise.all([getCredentialSummary(userId), localCredentialOf(userId)]);
  if (!summary) return null;
  const credential = local?.credential ?? null;
  const lock: CredentialLockState | null = credential
    ? {
        failedLoginCount: credential.failed_login_count,
        lockedUntil: credential.locked_until?.toISOString() ?? null,
        lastFailedLoginAt: credential.last_failed_login_at?.toISOString() ?? null,
      }
    : null;
  const canSetPassword = summary.hasPassword || (await formerAccountOf(userId)) !== null;
  return { ...summary, lock, canSetPassword };
}
