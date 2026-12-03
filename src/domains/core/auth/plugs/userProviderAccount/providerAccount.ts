// src/domains/core/auth/plugs/userProviderAccount/providerAccount.ts
// user の受け口 userProviderAccount(0〜1 個)の auth の項目: 管理画面の一般利用者・デモの一般利用者の作成と復元、
// ログインの名前(メール・電話)を書く user の書き手が頼む提供元のアカウント。
// 資格の操作の 3 段(@/domains/core/auth/services/server/credentials、D58 (1)): 項目の操作が ①②、呼び手が本体の取引で settle = ③。
// 提供元に写すのは資格だけ(表示名は写さない、D58 (3))。文言と状態は今までの user の作成の道と同じ:
// 作成の同じメール 409・ほか 500、復元のパスワードの書き込みの失敗 500、メール・電話のぶつかり 409・ほか 500
// 相手のアカウントは身元の表から引く(providerAccountOf: 選んだ実装の発行元の身元、02-6)。受け口の入力の providerType・providerUid
// (user の型、古い列)は読まない。身元の無い利用者(自前・デモ・外部ログインだけ)は提供元を呼ばない
// settle(③)は同じ取引で、作成の意図が作ったアカウントの身元(auth_identities)と用途 login の許可を書く(在れば何もしない)。
// 意図の無い settle(自前の作り手)は仮に行の古い列から身元を結ぶ(T67 で user の作り手が自前の subject とハッシュを受け口で渡すまでの 1 か所)。
// デモの利用者は身元を持たない(D97、02-4 の埋め戻しと同じ決まり)

import { rethrowIfNotConfigured } from "@/domains/core/auth/services/server/authPort";
import { credentialOps } from "@/domains/core/auth/services/server/credentials";
import { createProviderAccount, removeProviderAccountQuietly } from "@/domains/core/auth/services/server/identity/createProviderAccount";
import { emailAccountOf } from "@/domains/core/auth/services/server/identity/emailAccount";
import { providerAccountOf } from "@/domains/core/auth/services/server/identity/identityReads";
import { accountIssuerOf, linkAccountIdentity, linkLoginIdentity } from "@/domains/core/auth/services/server/identity/linkLoginIdentity";
// user の集約 userService は読まない(この項目は user の作成の道から読まれる: 値の輪になる。末端のファインダーを読む)
import { findIdentityUser } from "@/domains/core/user/services/server/finders/findIdentityUser";
import type { UserProviderAccountIntent, UserProviderAccountItem } from "@/domains/core/user/types";
import { AuthAccountExistsError } from "@/lib/authBackend/server";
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
    // 自前の行のハッシュは user が行に書く(提供元の側に別のアカウントは無い)
    const account = await providerAccountOf(userId);
    if (!account) return NO_INTENT;
    try {
      return await credentialOps.setPassword({ userId, account, password });
    } catch (error) {
      rethrowIfNotConfigured(error);
      throw new DomainError("Firebase認証情報の更新に失敗しました", { status: 500 });
    }
  },
  // メールがログインの名前なのはメールとパスワードのアカウントだけ(emailAccountOf、D58 (1)。Firebase の外部ログインのアカウントのメールは写さない)
  setLoginEmail: ({ userId, email }) =>
    writeLoginName(
      userId,
      { conflict: "同じメールアドレスのユーザーが既に存在します", failed: "メールアドレスの更新に失敗しました" },
      (account) => credentialOps.setLoginEmail({ userId, account, email }),
      emailAccountOf,
    ),
  setLoginPhone: ({ userId, phoneNumber }) =>
    writeLoginName(
      userId,
      { conflict: "同じ電話番号のユーザーが既に存在します", failed: "電話番号の更新に失敗しました" },
      (account) => credentialOps.setLoginPhone({ userId, account, phoneNumber }),
    ),
  async settle(intent, userId, tx) {
    const createdAccount = await credentialOps.createdAccountOf(intent, tx);
    await credentialOps.settle(intent, { userId, tx });
    if (createdAccount) {
      await linkAccountIdentity({ userId, subject: createdAccount }, tx);
      return;
    }
    // 仮の道(T67 で外す): 意図の無い作り手の行の古い列から身元を結ぶ
    const user = await findIdentityUser(userId, tx);
    if (!user || user.isDemo || !user.providerUid) return;
    const issuer = accountIssuerOf(user.providerType);
    if (issuer) await linkLoginIdentity({ userId, issuer, subject: user.providerUid }, tx);
  },
};
