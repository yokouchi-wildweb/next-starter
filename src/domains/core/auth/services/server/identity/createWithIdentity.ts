// src/domains/core/auth/services/server/identity/createWithIdentity.ts
//
// 本登録フォームの送信で、身元つきの利用者を作る・戻す auth の口(D41 D77 D15(a))。呼び手 = 登録の送信(../signup/submit.ts)だけ。
// 身元の渡し方は 2 つ:
// - identity: { issuer, subject }(確かめた身元: 外部の提供元・パスワードのログインで戻る退会者の自前の身元)
// - account: メールで登録するパスワード。資格の操作の 3 段(../credentials、D58 (1)): prepareSignupAccount(取引の外: 意図 → 提供元)→
//   createWithIdentity(呼び手の取引の中: 行の作成と意図を閉じる)→ 失敗したら discardSignupAccount(作ったアカウントを消す)。
//   選んだ口の実装に提供元のアカウントを作る(同じメールのアカウントが在れば 409、ほかの提供元の誤りは 500、未設定はそのまま)。
//   戻る利用者(existingUserId)が選んだ実装のアカウントを持つなら、作らずにパスワードを替える。
//   Gmail の点違いで戻る人は users.email が入力のアドレスになるので、そのアカウントのログインの名前も先に替える(D178)。
//   自前(local)で戻る利用者は、持っている身元によらず ② でハッシュだけを作り、行を戻した後の同じ TX で giveOwnCredential が
//   自前の身元と資格を 1 つにする(前のパスワードは消える)。ロックの状態も同じ TX、そのメールのログインの失敗の数は確定の後に消す。
//   自前で新しい人は ② は何も書かず(id とハッシュだけ)、行と同じ TX で自前の身元・login の許可・パスワードの資格を書く(linkCreatedAccount)
// どちらの枝も、行と同じ TX で身元の行(auth_identities)と用途 login の許可を書く(./linkLoginIdentity.ts)。
// 行を書くのは user の書き手 userService.createSignupUser(新規 = 節目 created via signup / 戻り = 同じ users.id を active に)。
// 退会者を断るかは呼び手が先に決める(../signup/withdrawn.ts)。身元の無い利用者(デモ・シミュレーター・管理画面)はここを通らない

import { queueAfterCommit, withAfterCommit } from "@/lib/drizzle";
import { REGISTRATION_DEFAULT_ROLE } from "@/domains/core/auth/constants/registration";
import type { User } from "@/domains/core/user/entities";
import { userService } from "@/domains/core/user/services/server/userService";
import type { UserLifecycleSignup } from "@/domains/core/user/types";
import { AuthAccountExistsError, authBackendStatus } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";
import { hashPassword } from "@/lib/passwordHash/server";

import { clearPasswordLockStateOfUser } from "../connections/store";
import { credentialOps, type CredentialIntent } from "../credentials";
import { clearLoginFailures } from "../loginLimit";
import { ACCOUNT_EXISTS_MESSAGE, createProviderAccount, removeProviderAccountQuietly } from "./createProviderAccount";
import type { IdentityKey } from "./findByIdentity";
import { providerAccountOf } from "./identityReads";
import { linkCreatedAccount, linkLoginIdentity } from "./linkLoginIdentity";
import { giveOwnCredential } from "./ownCredential";

/** 取引の外で用意したメールの登録のアカウント(created = 作った / held = 在る物のパスワードを替えた / own = 自前で戻る人のハッシュだけ) */
export type PreparedSignupAccount =
  | { kind: "created"; intentId: string | null; accountId: string; localPasswordHash?: string }
  | { kind: "held"; intent: CredentialIntent; emailIntent: CredentialIntent | null; account: IdentityKey }
  | { kind: "own"; hash: string };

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

/** メールの登録のアカウントを取引の外で用意する(①② 意図 → 提供元。表示名は提供元に写さない) */
export async function prepareSignupAccount(input: { email: string; password: string; existingUserId?: string | null }): Promise<PreparedSignupAccount> {
  // 自前で戻る人: 同じメールの確かめはしない(当たるのは本人の行)。ほかの人のメールなら users の一意が行を戻す時に 409
  if (input.existingUserId && authBackendStatus.selected === "local") {
    return { kind: "own", hash: await hashPassword(input.password) };
  }
  const held = input.existingUserId ? await providerAccountOf(input.existingUserId) : null;
  if (held && input.existingUserId) {
    // メールを先に: 断られても何も変わらない。後が失敗したら意図の照らし合わせが DB の値に戻す
    const emailIntent = await moveLoginEmail(input.existingUserId, held, input.email);
    const intent = await credentialOps.setPassword({ userId: input.existingUserId, account: held, password: input.password });
    return { kind: "held", intent, emailIntent, account: held };
  }
  const created = await createProviderAccount({ email: input.email, password: input.password });
  return { kind: "created", ...created };
}

/** 戻る人のアカウントのログインの名前を入力のアドレスにする(users.email と同じなら null)。そのアドレスのアカウントがほかに在れば 409 */
async function moveLoginEmail(userId: string, account: IdentityKey, email: string): Promise<CredentialIntent | null> {
  const stored = await userService.findLoginNameValues(userId);
  if (stored?.email === email) return null;
  try {
    return await credentialOps.setLoginEmail({ userId, account, email });
  } catch (error) {
    if (error instanceof AuthAccountExistsError) throw new DomainError(ACCOUNT_EXISTS_MESSAGE, { status: 409 });
    throw error;
  }
}

/** 用意したアカウントを片づける(行の作成が失敗した時。作ったアカウントは消す、替えたパスワードとログインの名前は意図の照らし合わせに任せる、自前で戻る人は何も書いていない) */
export async function discardSignupAccount(prepared: PreparedSignupAccount): Promise<void> {
  if (prepared.kind !== "created") return;
  await removeProviderAccountQuietly({ accountId: prepared.accountId, intentId: prepared.intentId });
}

/** 身元つきの利用者を作る・戻す(身元・login の許可・メールの登録の意図を閉じるまで同じ TX) */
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
    const prepared = input.account;
    if (prepared.kind === "held") {
      const result = await userService.createSignupUser({ ...common, tx });
      await linkLoginIdentity({ userId: result.user.id, issuer: prepared.account.issuer, subject: prepared.account.subject }, tx);
      if (prepared.emailIntent) await credentialOps.settle(prepared.emailIntent, { userId: result.user.id, tx });
      await credentialOps.settle(prepared.intent, { userId: result.user.id, tx });
      return { ...result, identity: prepared.account };
    }
    if (prepared.kind === "own") {
      // 行を先に戻す(giveOwnCredential は論理削除の行を断る。鍵の順も users が先)
      const result = await userService.createSignupUser({ ...common, tx });
      const { identity } = await giveOwnCredential({ userId: result.user.id, hash: prepared.hash, overwrite: true }, tx);
      await clearPasswordLockStateOfUser(result.user.id, tx);
      queueAfterCommit({ label: "auth.createWithIdentity clear login failures", run: () => clearLoginFailures(input.email) });
      return { ...result, identity };
    }
    const result = await userService.createSignupUser({ ...common, tx });
    const linked = await linkCreatedAccount(
      { userId: result.user.id, accountId: prepared.accountId, localPasswordHash: prepared.localPasswordHash },
      tx,
    );
    await credentialOps.settle({ intentId: prepared.intentId }, { userId: result.user.id, tx });
    if (!linked) throw new Error("createWithIdentity: 選んだ口の発行元が無い(アカウントの身元を結べない)");
    return { ...result, identity: { issuer: linked.issuer, subject: linked.subject } };
  });
}
