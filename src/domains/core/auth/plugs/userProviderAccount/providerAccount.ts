// src/domains/core/auth/plugs/userProviderAccount/providerAccount.ts
// user の受け口 userProviderAccount(0〜1 個)の auth の項目: 管理画面の一般利用者・デモの一般利用者の作成と復元、
// ログインの名前(メール)を書く user の書き手が頼む提供元のアカウント。
// 資格の操作の 3 段(@/domains/core/auth/services/server/credentials、D58 (1)): 項目の操作が ①②、呼び手が本体の取引で settle = ③。
// 提供元に写すのは資格だけ(表示名と電話番号は写さない、D58 (3))。文言と状態は今までの user の作成の道と同じ:
// 作成の同じメール 409・ほか 500、復元のパスワードの書き込みの失敗 500、メールのぶつかり 409・ほか 500
// 相手のアカウントは身元の表から引く(providerAccountOf: 選んだ実装の発行元の身元、02-6)。身元の無い利用者(自前・デモ・外部ログインだけ)は提供元を呼ばない
// settle(③)は同じ取引で、作成の意図が作ったアカウントの身元(auth_identities)と用途 login の許可を書く(在れば何もしない)。
// 自前(local)の実装の create は何も書かずに id とハッシュ(localPasswordHash)を返し、settle がその手がかりで自前の身元・login の許可・資格を書く。
// 自前の資格の作り手(管理者・自前の一般利用者・デモの一般利用者・復元)は linkLocalAccount で自前の身元・login の許可・パスワードの資格を
// 行と同じ取引で書く(subject = 作り手が決める値、ハッシュ = パスワードの資格の値)。
// ゲスト・シードのデモ利用者は身元を持たない(D97)。読み: localAccountOf・loginIssuersOf(user は auth を読まない)
// 以前の土台のアカウントだけを持つ論理削除済みの人の作り直し: formerAccountOf で見つけ、行を戻した後に giveOwnAccount で自前の資格を持たせる

import { rethrowIfNotConfigured } from "@/domains/core/auth/services/server/authPort";
import { credentialOps } from "@/domains/core/auth/services/server/credentials";
import { createProviderAccount, removeProviderAccountQuietly } from "@/domains/core/auth/services/server/identity/createProviderAccount";
import { deletedFormerAccountOf } from "@/domains/core/auth/services/server/identity/formerAccount";
import { giveOwnCredential } from "@/domains/core/auth/services/server/identity/ownCredential";
import { passwordAccountOf } from "@/domains/core/auth/services/server/identity/passwordAccount";
import { identityFor, loginIssuersOf, providerAccountOf } from "@/domains/core/auth/services/server/identity/identityReads";
import { linkAccountIdentity, linkCreatedAccount, linkLoginIdentity } from "@/domains/core/auth/services/server/identity/linkLoginIdentity";
import { upsertPasswordCredential } from "@/domains/core/auth/services/server/connections/store";
import type { UserProviderAccountIntent, UserProviderAccountItem } from "@/domains/core/user/types";
import { AuthAccountExistsError, LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

import type { CredentialAccount } from "@/domains/core/auth/services/server/credentials/ops";

const NO_INTENT: UserProviderAccountIntent = { intentId: null };

/** ログインの名前を書く操作の誤りを今までの文に写す(ぶつかり 409 / ほか 500。未設定は素通し)。身元の無い利用者は何もしない */
async function writeLoginName(
  userId: string,
  messages: { conflict: string; failed: string },
  write: (account: CredentialAccount) => Promise<UserProviderAccountIntent>,
  accountOf: (userId: string) => Promise<CredentialAccount | null> = providerAccountOf,
): Promise<UserProviderAccountIntent> {
  try {
    const account = await accountOf(userId);
    if (!account) return NO_INTENT;
    return await write(account);
  } catch (error) {
    rethrowIfNotConfigured(error);
    if (error instanceof AuthAccountExistsError) throw new DomainError(messages.conflict, { status: 409 });
    throw new DomainError(messages.failed, { status: 500 });
  }
}

export const item: UserProviderAccountItem = {
  create: (input) => createProviderAccount(input),
  remove: (account) => removeProviderAccountQuietly(account),
  async setPassword({ userId, password }) {
    // 自前の行のハッシュは linkLocalAccount が資格の表に書く(提供元の側に別のアカウントは無い)
    const account = await providerAccountOf(userId);
    if (!account) return NO_INTENT;
    try {
      return await credentialOps.setPassword({ userId, account, password });
    } catch (error) {
      rethrowIfNotConfigured(error);
      throw new DomainError("Firebase認証情報の更新に失敗しました", { status: 500 });
    }
  },
  // メールがログインの名前なのはパスワードを持つアカウントだけ(passwordAccountOf、D58 (1)。パスワードの無い Firebase の外部ログインのアカウントのメールは写さない)
  setLoginEmail: ({ userId, email }) =>
    writeLoginName(
      userId,
      { conflict: "同じメールアドレスのユーザーが既に存在します", failed: "メールアドレスの更新に失敗しました" },
      (account) => credentialOps.setLoginEmail({ userId, account, email }),
      passwordAccountOf,
    ),
  async settle(intent, userId, tx) {
    // 自前の実装が作ったアカウント(意図なし): 手がかりの id とハッシュで身元と資格を書く
    if ("localPasswordHash" in intent && intent.localPasswordHash) {
      await linkCreatedAccount({ userId, accountId: intent.accountId, localPasswordHash: intent.localPasswordHash }, tx);
      return;
    }
    const createdAccount = await credentialOps.createdAccountOf(intent, tx);
    await credentialOps.settle(intent, { userId, tx });
    if (createdAccount) await linkAccountIdentity({ userId, subject: createdAccount }, tx);
  },
  async linkLocalAccount({ userId, subject, passwordHash }, tx) {
    const identity = await linkLoginIdentity({ userId, issuer: LOCAL_AUTH_ISSUER, subject }, tx);
    await upsertPasswordCredential(identity.id, passwordHash, tx);
  },
  async providerAccountOf(userId, tx) {
    const account = await providerAccountOf(userId, tx);
    return account ? { subject: account.subject } : null;
  },
  async localAccountOf(userId, tx) {
    const identity = await identityFor(userId, LOCAL_AUTH_ISSUER, tx);
    return identity ? { subject: identity.subject } : null;
  },
  async formerAccountOf(userId, tx) {
    const account = await deletedFormerAccountOf(userId, tx);
    return account ? { subject: account.subject } : null;
  },
  async giveOwnAccount({ userId, passwordHash }, tx) {
    await giveOwnCredential({ userId, hash: passwordHash, overwrite: true }, tx);
  },
  loginIssuersOf: (userIds) => loginIssuersOf(userIds),
};
