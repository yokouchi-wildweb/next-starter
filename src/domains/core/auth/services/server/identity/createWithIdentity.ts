// src/domains/core/auth/services/server/identity/createWithIdentity.ts
//
// 本登録フォームの送信で、身元つきの利用者を作る・戻す auth の口(D41 D77 D15(a))。呼び手 = 登録の送信(../signup/submit.ts)だけ。
// 身元の渡し方は 2 つ:
// - identity: { issuer, subject }(確かめた身元: 外部の提供元・パスワードのログインで戻る退会者の自前の身元)
// - account: メールで登録するパスワード。prepareSignupAccount(取引の外: 新しい人は同じメールの自前のアカウントを 409 で断り、ハッシュを作る。何も書かない)→
//   createWithIdentity が行を書いた後の同じ TX で giveOwnCredential(自前の身元・login の許可・パスワードの資格を 1 つに)。
//   戻る利用者(existingUserId)は持っている身元によらず同じ道で、前のパスワードは消える。ロックの状態も同じ TX、そのメールのログインの失敗の数は確定の後に消す
// どちらの枝も、行と同じ TX で身元の行(auth_identities)と用途 login の許可を書く(./linkLoginIdentity.ts)。
// 行を書くのは user の書き手 userService.createSignupUser(新規 = 節目 created via signup / 戻り = 同じ users.id を active に)。
// 退会者を断るかは呼び手が先に決める(../signup/withdrawn.ts)。身元の無い利用者(デモ・シミュレーター・管理画面)はここを通らない

import { queueAfterCommit, withAfterCommit } from "@/lib/drizzle";
import { REGISTRATION_DEFAULT_ROLE } from "@/domains/core/auth/constants/registration";
import type { User } from "@/domains/core/user/entities";
import { userService } from "@/domains/core/user/services/server/userService";
import type { UserLifecycleSignup } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";
import { hashPassword } from "@/lib/passwordHash/server";

import { clearPasswordLockStateOfUser } from "../connections/store";
import { clearLoginFailures } from "../loginLimit";
import type { IdentityKey } from "./findByIdentity";
import { findLocalUserByEmail } from "./findLocalUserByEmail";
import { linkLoginIdentity } from "./linkLoginIdentity";
import { giveOwnCredential } from "./ownCredential";

/** 同じメールのアカウントが在る時の文言(管理画面の作成と同じ) */
const ACCOUNT_EXISTS_MESSAGE = "同じメールアドレスのユーザーが既に存在します";

/** 取引の外で用意したメールの登録のパスワード(hashPassword の値。計算の間、取引を開かない) */
export type PreparedSignupAccount = { hash: string };

export type CreateWithIdentityInput = {
  /** 確かめたメール(正規化済み) */
  email: string;
  /** フォームの表示名(名前の規則は user の書き手) */
  name: string;
  /** 省略 = 登録の既定のロール。有効なロールであること */
  role?: string;
  /** 戻す利用者(退会者・古い仮の行)。省略 = 新しく作る */
  existingUserId?: string | null;
  /** 登録の券の入口と方法(節目 created) */
  signup: UserLifecycleSignup;
  /** 新規・戻りのときの signupIp とログインの記録 signup */
  ip?: string;
  /** 呼び手の tx(一番外は withAfterCommit)。省略 = 自分で 1 つ開く */
  tx?: DbTransaction;
} & ({ identity: IdentityKey; account?: undefined } | { account: PreparedSignupAccount; identity?: undefined });

export type CreateWithIdentityResult = {
  /** 公開の列だけの利用者 */
  user: User;
  /** この呼び出しで行を作ったとき true */
  isNewUser: boolean;
  /** 退会者を戻したとき true */
  isRejoin: boolean;
  /** ログインに使う身元(セッションを出す身元) */
  identity: IdentityKey;
};

/**
 * メールの登録のパスワードを取引の外で用意する(何も書かない)。新しい人は同じメールの自前のアカウントが在れば 409。
 * 戻る人は確かめない(当たるのは本人の行)。ほかの人のメールなら users の一意が行を戻す時に 409
 */
export async function prepareSignupAccount(input: { email: string; password: string; existingUserId?: string | null }): Promise<PreparedSignupAccount> {
  if (!input.existingUserId && (await findLocalUserByEmail(input.email))) {
    throw new DomainError(ACCOUNT_EXISTS_MESSAGE, { status: 409 });
  }
  return { hash: await hashPassword(input.password) };
}

/** 身元つきの利用者を作る・戻す(身元・login の許可・パスワードの資格まで同じ TX) */
export async function createWithIdentity(input: CreateWithIdentityInput): Promise<CreateWithIdentityResult> {
  const common = {
    email: input.email,
    name: input.name,
    role: input.role ?? REGISTRATION_DEFAULT_ROLE,
    existingUserId: input.existingUserId ?? null,
    signup: input.signup,
    ip: input.ip,
  };
  return withAfterCommit(input.tx, async (tx) => {
    if (input.identity) {
      const identity = input.identity;
      const result = await userService.createSignupUser({ ...common, tx });
      await linkLoginIdentity({ userId: result.user.id, issuer: identity.issuer, subject: identity.subject }, tx);
      return { ...result, identity };
    }
    // 行を先に書く(giveOwnCredential は居ない・論理削除の行を断る。鍵の順も users が先)
    const result = await userService.createSignupUser({ ...common, tx });
    const { identity } = await giveOwnCredential({ userId: result.user.id, hash: input.account.hash, overwrite: true }, tx);
    if (input.existingUserId) {
      await clearPasswordLockStateOfUser(result.user.id, tx);
      queueAfterCommit({ label: "auth.createWithIdentity clear login failures", run: () => clearLoginFailures(input.email) });
    }
    return { ...result, identity };
  });
}
