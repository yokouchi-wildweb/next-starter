// src/domains/core/auth/plugs/userProviderAccount/providerAccount.ts
// user の受け口 userProviderAccount(0〜1 個)の auth の項目: 管理画面の一般利用者・デモの一般利用者の作成と復元、
// ログインの名前(メール・電話)を書く user の書き手が頼む提供元のアカウント。
// 資格の操作の 3 段(@/domains/core/auth/services/server/credentials、D58 (1)): 項目の操作が ①②、呼び手が本体の取引で settle = ③。
// 提供元に写すのは資格だけ(表示名は写さない、D58 (3))。文言と状態は今までの user の作成の道と同じ:
// 作成の同じメール 409・ほか 500、復元のパスワードの書き込みの失敗 500、メール・電話のぶつかり 409・ほか 500
// settle(③)は同じ取引で、その利用者の提供元のアカウントの身元(auth_identities)と用途 login の許可を書く(在れば何もしない、02-5)。
// デモの利用者は身元を持たない(D97、02-4 の埋め戻しと同じ決まり)

import { rethrowIfNotConfigured } from "@/domains/core/auth/services/server/authPort";
import { credentialOps } from "@/domains/core/auth/services/server/credentials";
import { createProviderAccount, removeProviderAccountQuietly } from "@/domains/core/auth/services/server/identity/createProviderAccount";
import { linkAccountIdentity } from "@/domains/core/auth/services/server/identity/linkLoginIdentity";
// user の集約 userService は読まない(この項目は user の作成の道から読まれる: 値の輪になる。末端のファインダーを読む)
import { findIdentityUser } from "@/domains/core/user/services/server/finders/findIdentityUser";
import type { UserProviderAccountIntent, UserProviderAccountItem, UserProviderAccountRef } from "@/domains/core/user/types";
import { AuthAccountExistsError } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

/** 提供元がアカウントを持たない providerType(自前の資格・デモ利用者 "demo-user-…") */
const NOT_PROVIDER_HELD: ReadonlySet<string> = new Set(["local", "custom"]);

const NO_INTENT: UserProviderAccountIntent = { intentId: null };

/** ログインの名前を書く操作の誤りを今までの文に写す(ぶつかり 409 / ほか 500。未設定は素通し) */
async function writeLoginName(
  account: UserProviderAccountRef,
  messages: { conflict: string; failed: string },
  write: () => Promise<UserProviderAccountIntent>,
): Promise<UserProviderAccountIntent> {
  if (NOT_PROVIDER_HELD.has(account.providerType) || !account.providerUid) return NO_INTENT;
  try {
    return await write();
  } catch (error) {
    rethrowIfNotConfigured(error);
    if (error instanceof AuthAccountExistsError) throw new DomainError(messages.conflict, { status: 409 });
    throw new DomainError(messages.failed, { status: 500 });
  }
}

export const item: UserProviderAccountItem = {
  create: (input) => createProviderAccount(input),
  remove: (account) => removeProviderAccountQuietly(account),
  async setPassword({ providerType, providerUid, userId, password }) {
    // 自前の行のハッシュは user が行に書く(提供元の側に別のアカウントは無い)
    if (providerType === "local") return NO_INTENT;
    try {
      return await credentialOps.setPassword({ userId, account: { providerType, providerUid }, password });
    } catch (error) {
      rethrowIfNotConfigured(error);
      throw new DomainError("Firebase認証情報の更新に失敗しました", { status: 500 });
    }
  },
  // メールがログインの名前なのはメールとパスワードの行だけ(D58 (1)。外部のログインの行のメールは提供元に写さない)
  setLoginEmail: ({ userId, email, ...account }) =>
    account.providerType !== "email" ? Promise.resolve(NO_INTENT) : writeLoginName(
      account,
      { conflict: "同じメールアドレスのユーザーが既に存在します", failed: "メールアドレスの更新に失敗しました" },
      () => credentialOps.setLoginEmail({ userId, account, email }),
    ),
  setLoginPhone: ({ userId, phoneNumber, ...account }) =>
    writeLoginName(
      account,
      { conflict: "同じ電話番号のユーザーが既に存在します", failed: "電話番号の更新に失敗しました" },
      () => credentialOps.setLoginPhone({ userId, account, phoneNumber }),
    ),
  async settle(intent, userId, tx) {
    await credentialOps.settle(intent, { userId, tx });
    const user = await findIdentityUser(userId, tx);
    if (!user || user.isDemo || !user.providerUid) return;
    await linkAccountIdentity({ userId, providerType: user.providerType, providerUid: user.providerUid }, tx);
  },
};
