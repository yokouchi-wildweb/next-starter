// src/domains/core/auth/services/server/reset/reset.ts
//
// パスワードの再設定(auth.reset、D79 D80 D82 D91 (d))。依存は createPasswordReset に渡す(単体テストは偽物、本物の束は ./index.ts)。
// - requestPasswordReset(POST /api/auth/password/forgot): パスワードを持つ人(./holder.ts)が居れば再設定のリンク(verificationLinks kind reset、
//   行き先をリンクの値に)を送る。居なければ 404 account_not_found『このメールアドレスのアカウントはありません』(D79: 画面でその場で出す。
//   未登録・外部ログインだけの人も同じ、D78 D89)。回数の制限は新規登録と同じ(ルートの signupEmail + リンクの宛先ごと)
// - completePasswordReset(POST /api/auth/password/reset、『続ける』の後の画面が新しいパスワードと送る): 形 → リンクを使い切る(POST だけ、
//   GET では使わない D65)→ 今もパスワードを持つ人か → パスワードを設定(setAccountPassword: 自前の資格 / 資格の操作の 3 段 + ロックの数の
//   リセット + 全セッションの失効 = sessions_invalidated_at)→ 確かめた身元 → 利用者の 1 関数(bindVerifiedIdentity、認証時刻 = 今)→
//   establishSession(今の端末にセッションを出し直す。退会・停止中の判断もここ)→『パスワードが変更されました』のメール(送りっぱなし)
// - スイッチ userEmailPassword が切で一般の利用者(../emailPassword.ts)= パスワードを持つ人が居ないのと同じ答え(404 account_not_found、送らない。区分を明かさない)。管理者はいつも通る
// - accountStatusOf(POST /api/auth/password/account-status): 選んだ実装のパスワードをクライアントで確かめて断られた後、理由を分ける(D82)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { authConfig } from "@/domains/core/auth/config";
import type { LoginFailureCode } from "@/domains/core/auth/constants/loginFailure";
import { PasswordResetSchema } from "@/domains/core/auth/entities/schema";
import type { VerifiedCredential } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";
import { sanitizeRedirectPath } from "@/lib/url";

import type { ConsumedLink, IssueLinkInput } from "../verificationLinks/types";
import type { HolderIdentity, PasswordHolder } from "./holder";

/** パスワードを持つアカウントが無い(404 account_not_found、D79 D82) */
export class AccountNotFoundError extends DomainError {
  constructor() {
    super(authConfig.login.texts.failures.account_not_found, { status: 404, code: "account_not_found" satisfies LoginFailureCode });
    this.name = "AccountNotFoundError";
  }
}

export type PasswordResetDeps<Bound, Established extends { requiresReactivation: boolean }> = {
  passwordHolderOf: (email: string) => Promise<PasswordHolder | null>;
  holderOfUser: (userId: string) => Promise<PasswordHolder | null>;
  /** この利用者がメール + パスワードを使えるか(管理者はいつも、一般の利用者はスイッチ userEmailPassword が入の時) */
  passwordOpenFor: (userId: string) => Promise<boolean>;
  issueLink: (input: IssueLinkInput<"reset">) => Promise<{ expiresAt: Date }>;
  consumeLink: (token: string, kind: "reset") => Promise<ConsumedLink<"reset">>;
  /** 新しいパスワードを設定し、全セッションを失効させる(setAccountPassword)。返すのは、そのパスワードでログインする身元 */
  setPassword: (userId: string, password: string) => Promise<HolderIdentity>;
  bindVerifiedIdentity: (verified: VerifiedCredential) => Promise<Bound | null>;
  establishSession: (params: { cookies: ResponseCookies; identity: Bound; ip?: string }) => Promise<Established>;
  /** 『パスワードが変更されました』(送りっぱなし。失敗で再設定を止めない) */
  notifyChanged: (userId: string) => void;
  /** 断った理由を audit_logs に残す(signupAudit の flow password_reset) */
  recordFailure: (reason: "user_not_found" | "invalid_input", email: string | null) => Promise<void>;
  now?: () => Date;
};

export type CompletePasswordResetInput = {
  /** 本文 { token, password } */
  body: unknown;
  /** セッションの Cookie を置く応答 */
  cookies: ResponseCookies;
  ip?: string;
};

export type CompletePasswordResetResult = {
  /** 元の行き先(リンクの値、無ければ null = 画面の既定) */
  destination: string | null;
  requiresReactivation: boolean;
};

function toDestination(value: string | null | undefined): string | null {
  if (!value) return null;
  const NONE = "\u0000";
  const sanitized = sanitizeRedirectPath(value, NONE);
  return sanitized === NONE ? null : sanitized;
}

export function createPasswordReset<Bound, Established extends { requiresReactivation: boolean }>(
  deps: PasswordResetDeps<Bound, Established>,
) {
  const now = deps.now ?? (() => new Date());

  /** 再設定のリンクを送る(持つ人が居なければ AccountNotFoundError) */
  async function requestPasswordReset(input: { email: string; destination?: string | null }): Promise<{ expiresAt: Date }> {
    const holder = await deps.passwordHolderOf(input.email);
    if (!holder || !(await deps.passwordOpenFor(holder.userId))) {
      await deps.recordFailure("user_not_found", input.email);
      throw new AccountNotFoundError();
    }
    return deps.issueLink({
      kind: "reset",
      email: input.email,
      userId: holder.userId,
      context: { destination: toDestination(input.destination) },
    });
  }

  /** リンクと新しいパスワードで設定し、今の端末をそのままログインさせる(D80) */
  async function completePasswordReset(input: CompletePasswordResetInput): Promise<CompletePasswordResetResult> {
    const parsed = PasswordResetSchema.safeParse(input.body);
    if (!parsed.success) {
      await deps.recordFailure("invalid_input", null);
      throw new DomainError(parsed.error.errors[0]?.message ?? "入力内容が不正です", { status: 400 });
    }
    const link = await deps.consumeLink(parsed.data.token, "reset");
    // リンクを送った後にパスワードを外した・退会した人は使えない(無効のリンクと同じ答え)
    const holder = link.userId ? await deps.holderOfUser(link.userId) : null;
    if (!holder || !(await deps.passwordOpenFor(holder.userId))) {
      await deps.recordFailure("user_not_found", link.email);
      throw new AccountNotFoundError();
    }

    // 以前の土台の人はここで自前の身元ができるので、holder の身元ではなく返った身元でセッションを出す
    const identity = await deps.setPassword(holder.userId, parsed.data.password);

    // 失効の境目(今)と同じ秒の認証は通る(invalidationBoundary)。退会・停止中・2 つ目の要素の判断は 1 関数と establishSession
    const bound = await deps.bindVerifiedIdentity({
      accountId: identity.subject,
      issuer: identity.issuer,
      email: link.email,
      authTime: Math.floor(now().getTime() / 1000),
      method: "pwd",
    });
    if (!bound) throw new AccountNotFoundError();
    const { requiresReactivation } = await deps.establishSession({ cookies: input.cookies, identity: bound, ip: input.ip });

    deps.notifyChanged(holder.userId);
    return { destination: toDestination(link.context?.destination), requiresReactivation };
  }

  /** パスワードのログインを断られた理由(パスワードを持つ人が居れば wrong_password) */
  async function accountStatusOf(email: string): Promise<LoginFailureCode> {
    return (await deps.passwordHolderOf(email)) ? "wrong_password" : "account_not_found";
  }

  return { requestPasswordReset, completePasswordReset, accountStatusOf };
}
