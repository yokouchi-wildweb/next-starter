// src/domains/core/auth/services/server/credentials/ops.ts
//
// 資格の操作(D58 (1)): 提供元(口 auth の外部の実装)へ資格を書くのはここだけ。3 段で行う:
//   ① 短い取引で意図を積む(intentStore.open。呼び手の取引の外)
//   ② 取引の外で提供元を呼ぶ。断られたら意図を failed で閉じて投げる
//   ③ 呼び手が本体の取引で DB を書き、settle(intent, { userId }, tx) で意図を閉じる
// ②と③の間で落ちた意図は照合(./reconcile.ts、cron auth-intent-reconcile)が閉じる(作ったアカウントは消す)。
// 操作は繰り返してよい形: 「この値にする」(update)・「無ければ成功」(delete)。
// 提供元に写すのは資格だけ(D58 (3)): メール・パスワード・ログインの電話。表示名は写さない。
// 自前(local)の実装は提供元が自分の DB なので意図を積まない(intentId null。呼び手の取引の中で今の通り書く)。
// 作る時は ② で何も書かない: 同じメールを確かめ(口の findAccountByEmail = 自前の身元)、アカウントの id(新しい UUID = 自前の身元の subject)と
// パスワードのハッシュ(口 local と同じ @/lib/passwordHash)を返す。③ の呼び手が行と同じ取引で自前の身元・login の許可・資格を書く
// (../identity/linkLoginIdentity.ts の linkCreatedAccount。身元の行は利用者の行が要るので口の store.create では作れない)
// 切り替えを待つ間(D103、../identity/switchGate.ts)は始める操作(作る・パスワード・メール・電話)を 503 で断る。始めた物を閉じる settle・compensate は通す

import { randomUUID } from "crypto";

import { AuthAccountExistsError, authBackendStatus, type AuthOperations } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { hashPassword } from "@/lib/passwordHash/server";

import { getAuthOperations } from "../authPort";
import { assertSwitchDone } from "../identity/switchGate";
import { describeIntentError, intentStore, type IntentStore } from "./intentStore";

/** 意図の手がかり(local の実装では null = 積んでいない) */
export type CredentialIntent = { intentId: string | null };

/** 作ったアカウント(localPasswordHash = 自前の実装のアカウントのハッシュ。③ が資格の行へ書く) */
export type CreatedCredentialAccount = { accountId: string; localPasswordHash?: string } & CredentialIntent;

/** 意図の相手のアカウント = 身元(D4: 発行元の字面と subject = 提供元のアカウントの id、02-6) */
export type CredentialAccount = { issuer: string; subject: string };

export type CredentialOpsDeps = {
  store: IntentStore;
  /** 口 auth の操作(tx は local の store だけが使う) */
  operations: (tx?: DbTransaction) => AuthOperations;
  /** 選んだ実装が自前(local)か */
  isLocal: () => boolean;
  /** 選んだ実装のアカウントの発行元(作ったアカウントの身元) */
  accountIssuer: () => string;
  /** 切り替えを待つ守り(省略 = 守らない。本物の束は assertSwitchDone) */
  assertReady?: () => Promise<void>;
};

export function createCredentialOps(deps: CredentialOpsDeps) {
  const ready = deps.assertReady ?? (async () => {});
  /** ①②: 意図を積んで提供元を呼ぶ。断られたら failed で閉じて元の誤りを投げる */
  async function run<T>(
    open: Parameters<IntentStore["open"]>[0],
    call: (operations: AuthOperations) => Promise<T>,
  ): Promise<{ result: T; intentId: string }> {
    const intentId = await deps.store.open(open);
    try {
      return { result: await call(deps.operations()), intentId };
    } catch (error) {
      await deps.store.close(intentId, "failed", { error: describeIntentError(error) }).catch((closeError: unknown) => {
        console.error("[auth] failed to close a credential intent as failed", closeError);
      });
      throw error;
    }
  }

  /** 作ったアカウントを消して意図を compensated で閉じる */
  async function compensateAccount(account: CredentialAccount & CredentialIntent, tx?: DbTransaction): Promise<void> {
    try {
      await deps.operations(tx).deleteAccount(account.subject);
    } catch (error) {
      console.error("[auth] failed to delete the provider account after a failed insert", error);
      return;
    }
    if (account.intentId) {
      await deps.store.close(account.intentId, "compensated").catch((error: unknown) => {
        console.error("[auth] failed to close a credential intent as compensated", error);
      });
    }
  }

  return {
    /**
     * 提供元のアカウントを作る(メールとパスワードだけを写す)。作ったら意図にアカウントの id を足す。
     * local の実装は何も書かずに id とハッシュを返す(意図なし。③ が身元と資格を書く)。同じメールは AuthAccountExistsError のまま投げる
     */
    async createAccount(input: { email: string; password: string }, tx?: DbTransaction): Promise<CreatedCredentialAccount> {
      await ready();
      if (deps.isLocal()) {
        if (await deps.operations(tx).findAccountByEmail(input.email)) throw new AuthAccountExistsError("email");
        return { accountId: randomUUID(), intentId: null, localPasswordHash: await hashPassword(input.password) };
      }
      const { result, intentId } = await run(
        { operation: "create_account", target: input.email },
        (operations) => operations.createAccount({ email: input.email, password: input.password }),
      );
      try {
        await deps.store.recordAccount(intentId, result.accountId);
      } catch (error) {
        // id を残せない = 行を作る前に止める。作ったアカウントは今消す(消せなければ照合がメールで見つけて消す)
        await compensateAccount({ issuer: deps.accountIssuer(), subject: result.accountId, intentId });
        throw error;
      }
      return { accountId: result.accountId, intentId };
    },

    /** 作ったアカウントを消して意図を compensated で閉じる(行の作成が失敗した時。消す失敗は記録だけ: 照合が後で消す) */
    compensateAccount,

    /** パスワードを決める・変える(「この値にする」)。local は呼ばない(ハッシュは呼び手が自分の取引で書く) */
    async setPassword(input: { userId: string | null; account: CredentialAccount; password: string }): Promise<CredentialIntent> {
      await ready();
      const { intentId } = await run(
        { operation: "set_password", issuer: input.account.issuer, userId: input.userId, accountId: input.account.subject },
        (operations) => operations.updateAccount(input.account.subject, { password: input.password }),
      );
      return { intentId };
    },

    /** ログインの名前のメールを変える(「この値にする」) */
    async setLoginEmail(input: { userId: string; account: CredentialAccount; email: string }): Promise<CredentialIntent> {
      await ready();
      const { intentId } = await run(
        {
          operation: "set_login_email",
          issuer: input.account.issuer,
          userId: input.userId,
          accountId: input.account.subject,
          target: input.email,
        },
        (operations) => operations.updateAccount(input.account.subject, { email: input.email }),
      );
      return { intentId };
    },

    /** ログインの名前の電話を変える(null = 外す。「この値にする」) */
    async setLoginPhone(input: { userId: string; account: CredentialAccount; phoneNumber: string | null }): Promise<CredentialIntent> {
      await ready();
      const { intentId } = await run(
        {
          operation: "set_login_phone",
          issuer: input.account.issuer,
          userId: input.userId,
          accountId: input.account.subject,
          target: input.phoneNumber,
        },
        (operations) => operations.updateAccount(input.account.subject, { phoneNumber: input.phoneNumber }),
      );
      return { intentId };
    },

    /** 作成の意図が作ったアカウントの id(③ の取引で身元を書く呼び手が読む。作成でない・意図なしは null) */
    createdAccountOf(intent: CredentialIntent, tx?: DbTransaction): Promise<string | null> {
      return intent.intentId ? deps.store.createdAccountOf(intent.intentId, tx) : Promise.resolve(null);
    },

    /** ③ 本体の取引で意図を閉じる(local の null は何もしない) */
    async settle(intent: CredentialIntent, options: { userId?: string | null; tx?: DbTransaction } = {}): Promise<void> {
      if (!intent.intentId) return;
      await deps.store.close(intent.intentId, "done", { userId: options.userId ?? null, tx: options.tx });
    },
  };
}

export type CredentialOps = ReturnType<typeof createCredentialOps>;

/** 本物の束(意図の表・選んだ口) */
export const credentialOps: CredentialOps = createCredentialOps({
  store: intentStore,
  operations: (tx) => getAuthOperations(tx),
  isLocal: () => authBackendStatus.selected === "local",
  accountIssuer: () => getAuthOperations().accountIssuer(),
  assertReady: assertSwitchDone,
});
