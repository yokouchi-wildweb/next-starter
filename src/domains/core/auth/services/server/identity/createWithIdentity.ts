// src/domains/core/auth/services/server/identity/createWithIdentity.ts
//
// 本登録フォームの送信で、身元つきの利用者を作る・戻す auth の口(D41 D77 D15(a))。呼び手 = 登録の送信(../signup/submit.ts)だけ。
// 身元の渡し方は 2 つ:
// - identity: { issuer, subject }(確かめた身元: 外部の提供元・パスワードのログインで戻る退会者の自前の身元)。
//   新しく作る行の古い列 provider_type は ./issuerReading.ts の providerTypeToCreate(D29)
// - account: メールで登録するパスワード。資格の操作の 3 段(../credentials、D58 (1)): prepareSignupAccount(取引の外: 意図 → 提供元)→
//   createWithIdentity(呼び手の取引の中: 行の作成と意図を閉じる)→ 失敗したら discardSignupAccount(作ったアカウントを消す)。
//   選んだ口の実装に提供元のアカウントを作る(同じメールのアカウントが在れば 409、ほかの提供元の誤りは 500、未設定はそのまま)。
//   戻る利用者(existingUserId)が選んだ実装のアカウントを持つなら、作らずにパスワードを替える
// どちらの枝も、行と同じ TX で身元の行(auth_identities)と用途 login の許可を書く(./linkLoginIdentity.ts)。
// 行を書くのは user の書き手 userService.createSignupUser(新規 = 節目 created via signup / 戻り = 同じ users.id を active に)。
// 退会者を断るかは呼び手が先に決める(../signup/withdrawn.ts)。身元の無い利用者(デモ・シミュレーター・管理画面)はここを通らない

import { REGISTRATION_DEFAULT_ROLE } from "@/domains/core/auth/constants/registration";
import type { User } from "@/domains/core/user/entities";
import { withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { userService } from "@/domains/core/user/services/server/userService";
import type { UserLifecycleSignup, UserProviderType } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { credentialOps, type CredentialIntent } from "../credentials";
import { createProviderAccount, removeProviderAccountQuietly } from "./createProviderAccount";
import type { IdentityKey } from "./findByIdentity";
import { providerAccountOf } from "./identityReads";
import { providerTypeToCreate } from "./issuerReading";
import { linkAccountIdentity, linkLoginIdentity } from "./linkLoginIdentity";

/** 取引の外で用意したメールの登録のアカウント */
export type PreparedSignupAccount =
  | { kind: "created"; intentId: string; providerType: UserProviderType; providerUid: string }
  | { kind: "held"; intent: CredentialIntent; account: IdentityKey };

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
  /** 呼び手の tx(一番外は withUserLifecycleTransaction)。省略 = 自分で 1 つ開く */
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
  const held = input.existingUserId ? await providerAccountOf(input.existingUserId) : null;
  if (held && input.existingUserId) {
    const intent = await credentialOps.setPassword({ userId: input.existingUserId, account: held, password: input.password });
    return { kind: "held", intent, account: held };
  }
  const { intentId, providerType, providerUid } = await createProviderAccount({ email: input.email, password: input.password });
  return { kind: "created", intentId, providerType, providerUid };
}

/** 用意したアカウントを片づける(行の作成が失敗した時。作ったアカウントは消す、替えたパスワードは意図の照らし合わせに任せる) */
export async function discardSignupAccount(prepared: PreparedSignupAccount): Promise<void> {
  if (prepared.kind !== "created") return;
  await removeProviderAccountQuietly({ providerType: prepared.providerType, providerUid: prepared.providerUid, intentId: prepared.intentId });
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
  return withUserLifecycleTransaction(input.tx, async (tx) => {
    if (input.identity) {
      const identity = input.identity;
      // 戻りは前の行の古い列を残す(provider_type を読み替えない)
      const old = common.existingUserId ? {} : { providerType: providerTypeToCreate(identity.issuer), providerUid: identity.subject };
      const result = await userService.createSignupUser({ ...common, tx, ...old });
      await linkLoginIdentity({ userId: result.user.id, issuer: identity.issuer, subject: identity.subject }, tx);
      return { ...result, identity };
    }
    const prepared = input.account;
    if (prepared.kind === "held") {
      const result = await userService.createSignupUser({ ...common, tx });
      await linkLoginIdentity({ userId: result.user.id, issuer: prepared.account.issuer, subject: prepared.account.subject }, tx);
      await credentialOps.settle(prepared.intent, { userId: result.user.id, tx });
      return { ...result, identity: prepared.account };
    }
    const result = await userService.createSignupUser({ ...common, tx, providerType: prepared.providerType, providerUid: prepared.providerUid });
    const linked = await linkAccountIdentity({ userId: result.user.id, subject: prepared.providerUid }, tx);
    await credentialOps.settle({ intentId: prepared.intentId }, { userId: result.user.id, tx });
    if (!linked) throw new Error("createWithIdentity: 選んだ口の発行元が無い(アカウントの身元を結べない)");
    return { ...result, identity: { issuer: linked.issuer, subject: linked.subject } };
  });
}
