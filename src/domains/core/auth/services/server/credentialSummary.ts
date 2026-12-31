// src/domains/core/auth/services/server/credentialSummary.ts
//
// 資格の要約(auth.credentialSummary、D14・D15(a)): その利用者がパスワードを持つか・使える方法・本人がマイページで変えられるか。
// 画面は資格の置き場で分けずにこれを読む(useCredentialSummary / useAdminCredentialSummary、GET /api/me/credentials・
// GET /api/admin/user/[userId]/credentials)。身元と資格の表から読む(02-6):
// - 自前の身元にハッシュのある資格 → pwd(本人の変更は無い)
// - 選んだ実装のメールとパスワードのアカウント(./identity/passwordAccount.ts)→ pwd・link
// - passwordHolder = パスワードの持ち方(パスワードを持つ人の 1 つの判断 reset/holder.ts holderOfUser と同じ順: 自前の資格が先)。
//   own = 自前の資格(変える時は今のパスワード)/ provider = 選んだ実装のアカウント(変える時は画面が口 authClient でログインし直したトークン)/ null = 持たない
// - selfPasswordChange = 本人がマイページで変えられるか = パスワードを持つ(POST /api/me/password/change が両方の持ち方を扱う、02-7)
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
import { passwordAccountOf } from "./identity/passwordAccount";
import { localCredentialOf } from "./identity/identityReads";

/** パスワードの持ち方(変更の画面が今のパスワードの確かめ方を選ぶ) */
export type PasswordHolderKind = "own" | "provider";

export type CredentialSummary = {
  /** パスワードの資格を持つか(提供元のメールとパスワード、またはハッシュのある自前の資格) */
  hasPassword: boolean;
  /** 使える方法(短い名前、セッションのクレーム amr と同じ語。重なりなし) */
  methods: AuthMethod[];
  /** 本人がマイページの手順でパスワードを変えられるか(パスワードを持つ人。持たない人は『パスワードを設定』) */
  selfPasswordChange: boolean;
  /** パスワードの持ち方: own = 自前の資格 / provider = 選んだ実装(Firebase など)のアカウント / null = 持たない */
  passwordHolder: PasswordHolderKind | null;
  /** ログインに使える身元の発行元(login の許可のある身元、重なりなし・字面の順)。身元を持たない利用者は空 */
  loginIssuers: string[];
};

/** 読んだ事実から要約を作る */
export function summarizeCredentials(facts: {
  isDemo: boolean;
  /** 自前の資格にハッシュがある */
  ownPassword: boolean;
  /** 選んだ実装のメールとパスワードのアカウントがある */
  passwordAccount: boolean;
  /** 自前・メールとパスワードのアカウント以外の身元に login の許可がある */
  otherLogin: boolean;
}): Omit<CredentialSummary, "loginIssuers"> {
  const methods: AuthMethod[] = [];
  if (facts.ownPassword || facts.passwordAccount) methods.push("pwd");
  if (facts.passwordAccount) methods.push("link");
  if (facts.otherLogin) methods.push("oauth");
  if (facts.isDemo) methods.push("token");
  const hasPassword = facts.ownPassword || facts.passwordAccount;
  // 持ち方の順は holderOfUser と同じ(自前の資格があれば提供元は見ない)
  const passwordHolder: PasswordHolderKind | null = facts.ownPassword ? "own" : facts.passwordAccount ? "provider" : null;
  return { hasPassword, methods, selfPasswordChange: hasPassword, passwordHolder };
}

/** 利用者の資格の要約。居なければ null */
export async function getCredentialSummary(userId: string): Promise<CredentialSummary | null> {
  const user = await userService.get(userId);
  if (!user) return null;
  const [local, passwordAccount, grants] = await Promise.all([localCredentialOf(userId), passwordAccountOf(userId), listGrantsOfUser(userId)]);
  const otherLogin = grants.some(
    (grant) =>
      grant.use === LOGIN_USE &&
      grant.issuer !== LOCAL_AUTH_ISSUER &&
      !(passwordAccount && grant.issuer === passwordAccount.issuer && grant.subject === passwordAccount.subject),
  );
  const loginIssuers = [...new Set(grants.filter((grant) => grant.use === LOGIN_USE).map((grant) => grant.issuer))].sort();
  return {
    ...summarizeCredentials({
      isDemo: user.isDemo === true,
      ownPassword: Boolean(local?.credential?.hash),
      passwordAccount: passwordAccount !== null,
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
