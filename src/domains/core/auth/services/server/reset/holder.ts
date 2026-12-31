// src/domains/core/auth/services/server/reset/holder.ts
//
// パスワードを持つ人(auth.reset、D78 D89 D101): 本登録済みの利用者のうち、パスワードの資格を持つ人。持ち方は 3 つ(setAccountPassword と同じ振り分け):
// - local: 自前の身元(発行元 "local")とパスワードの資格(auth_password_credentials)
// - provider: 選んだ口 auth の実装(Firebase など)のメールとパスワードのアカウント(passwordAccountOf: パスワードを持つアカウント = AuthAccount.hasPassword。外部の提供元がつながっていても足したパスワードは数える)
// - former: 以前の土台の人(formerAccountOf: 口を自前に移した後、前の実装のアカウントだけを持つ人)。自前のパスワードはまだ無く、再設定で決める。
//   ログインはまだできない: パスワードを変える・足すの判断では持たない人として扱う(../account/password.ts)
// 同じメールに何人か居れば、local / provider の人が former の人より先(利用者の古さによらない)。
// 外部ログインだけの人・手段の無い人・退会者は持たない(null)= 『このメールアドレスのアカウントはありません』(D79 D82)。
// 読み手: パスワードの再設定(./reset.ts)・ログインの失敗の理由(POST /api/auth/password/account-status)・重複の確かめの手段(../duplicates)。
// provider の確かめは提供元を読む(取引の外で呼ぶ。自前の資格があれば読まない)。依存は createPasswordHolders に渡す(本物の束は ./index.ts)

import type { DbTransaction } from "@/lib/crud/server";

import { normalizeEmail } from "@/utils/normalizeEmail";

/** 身元の鍵(発行元の字面と subject = 提供元のアカウントの id) */
export type HolderIdentity = { issuer: string; subject: string };

export type PasswordHolder = {
  userId: string;
  /** local = 自前の資格 / provider = 選んだ実装のアカウント / former = 以前の土台のアカウントだけ(自前のパスワードはまだ無い) */
  kind: "local" | "provider" | "former";
  /** パスワードでログインする身元。former は以前の土台の身元で、これではログインできない(決めた後の身元は setAccountPassword が返す) */
  identity: HolderIdentity;
};

export type PasswordHolderDeps = {
  /** 正規化したメールの、論理削除されていない利用者(古い順) */
  listUsers: (normalizedEmail: string, tx?: DbTransaction) => Promise<Array<{ id: string; status: string }>>;
  isRegistered: (status: string) => boolean;
  /** 自前の身元とパスワードの資格(資格の無い身元は credential null) */
  localCredentialOf: (userId: string, tx?: DbTransaction) => Promise<{ identity: HolderIdentity; credential: unknown | null } | null>;
  /** 選んだ実装のメールとパスワードのアカウント(提供元を読む) */
  passwordAccountOf: (userId: string) => Promise<HolderIdentity | null>;
  /** 以前の土台のアカウント(口が自前の時だけ。提供元は読まない) */
  formerAccountOf: (userId: string, tx?: DbTransaction) => Promise<HolderIdentity | null>;
};

export function createPasswordHolders(deps: PasswordHolderDeps) {
  /** 利用者がパスワードを持てば、その持ち方と身元 */
  async function holderOfUser(userId: string, tx?: DbTransaction): Promise<PasswordHolder | null> {
    const local = await deps.localCredentialOf(userId, tx);
    if (local?.credential) {
      return { userId, kind: "local", identity: { issuer: local.identity.issuer, subject: local.identity.subject } };
    }
    const account = await deps.passwordAccountOf(userId);
    if (account) return { userId, kind: "provider", identity: { issuer: account.issuer, subject: account.subject } };
    const former = await deps.formerAccountOf(userId, tx);
    return former ? { userId, kind: "former", identity: { issuer: former.issuer, subject: former.subject } } : null;
  }

  /** メールでパスワードを持つ人を引く(本登録済みの利用者だけ。無ければ null) */
  async function passwordHolderOf(email: string, tx?: DbTransaction): Promise<PasswordHolder | null> {
    const normalized = normalizeEmail(email);
    if (!normalized) return null;
    let former: PasswordHolder | null = null;
    for (const user of await deps.listUsers(normalized, tx)) {
      if (!deps.isRegistered(user.status)) continue;
      const holder = await holderOfUser(user.id, tx);
      if (holder && holder.kind !== "former") return holder;
      former ??= holder;
    }
    return former;
  }

  return { holderOfUser, passwordHolderOf };
}
