// src/domains/core/auth/services/server/account/password.ts
//
// 本人のパスワードを決める・変える(auth.account、D89 D101 D111 (d) D112 D80)。依存は createOwnPassword に渡す(単体テストは偽物、本物の束は ./index.ts)。
// - setOwnPassword: パスワードをまだ持たない人(外部ログインだけの人・以前の土台の人 = 持ち方 former)がパスワードを足す(本人確認のやり直しもメールの確かめのやり直しも無い、D89 D112)。
//   決まり(passwordRuleSchema)→ もう持つ 409 password_exists(変えるのは changeOwnPassword)→ メールが無い 400 email_required(先に『メールを登録』、D91 (f))→
//   資格の操作 1 つ(deps.attachPassword: 選んだ実装の保存先へ。持つアカウント / 同じメールのアカウント / 新しく作る、D111 (d))→
//   ログインの方法を足した知らせ auth.loginAdded(メールのある人へ、送りっぱなし)。セッションは触らない
// - changeOwnPassword: 今のパスワードを確かめる(自前 = currentPassword をハッシュで / 提供元 = 画面が今のパスワードでログインし直したトークン currentIdToken を
//   ../passwordIdToken.ts で = パスワードで入った証明だけ、アカウントが持つ物と同じ・認証が 5 分以内)→ setAccountPassword(決まり・ロックの数を戻す・全セッションを失効)→
//   今の端末へセッションを出し直す(bindVerifiedIdentity → establishSession)→ auth.passwordChanged(送りっぱなし)
// - どちらも先にスイッチ userEmailPassword(../emailPassword.ts): 切で一般の利用者なら 403 email_password_closed。管理者はいつも通る

import { DomainError } from "@/lib/errors";
import { PASSWORD_REQUIRED_MESSAGE, passwordRuleSchema } from "@/lib/passwordHash";

import { EmailPasswordClosedError } from "../emailPassword";
import type { PasswordHolder } from "../reset/holder";

/** 提供元のトークンの認証が新しいとみなす秒(画面がログインし直した直後だけ通す) */
export const CURRENT_TOKEN_MAX_AGE_SECONDS = 5 * 60;

export const WRONG_CURRENT_PASSWORD_MESSAGE = "現在のパスワードが違います";

/** パスワードをもう持つ人が足そうとした(変えるのは changeOwnPassword) */
export class PasswordExistsError extends DomainError {
  constructor() {
    super("パスワードは設定済みです。変更はパスワードの変更から行ってください", { status: 409, code: "password_exists" });
    this.name = "PasswordExistsError";
  }
}

export type ChangeOwnPasswordInput = {
  userId: string;
  /** 自前のパスワードの人の今のパスワード */
  currentPassword?: string | null;
  /** 選んだ実装のパスワードの人: 画面が今のパスワードでログインし直したトークン */
  currentIdToken?: string | null;
  newPassword: string;
};

export type OwnPasswordDeps<Cookies> = {
  holderOfUser: (userId: string) => Promise<PasswordHolder | null>;
  /** この利用者がメール + パスワードを使えるか(管理者はいつも、一般の利用者はスイッチ userEmailPassword が入の時) */
  passwordOpenFor: (userId: string) => Promise<boolean>;
  emailOf: (userId: string) => Promise<string | null | undefined>;
  /** 資格の操作 1 つでパスワードを足す(保存先は選んだ実装) */
  attachPassword: (input: { userId: string; email: string; password: string }) => Promise<void>;
  /** 自前のパスワードを照らす */
  verifyLocalPassword: (userId: string, password: string) => Promise<boolean>;
  /** 提供元のトークンをパスワードで入った証明として照らす(通らない・手段が pwd でなければ null) */
  verifyIdToken: (token: string) => Promise<{ accountId: string; issuer: string; authTime: number | null } | null>;
  setPassword: (userId: string, password: string) => Promise<unknown>;
  /** 今の端末へセッションを出し直す */
  reissueSession: (input: { holder: PasswordHolder; email: string | null; cookies: Cookies; ip?: string }) => Promise<void>;
  notifyLoginAdded: (userId: string) => void;
  notifyPasswordChanged: (userId: string) => void;
  now?: () => Date;
};

function checkRule(password: unknown): string {
  const checked = passwordRuleSchema.safeParse(password);
  if (!checked.success) throw new DomainError(checked.error.errors[0]?.message ?? PASSWORD_REQUIRED_MESSAGE, { status: 400 });
  return checked.data;
}

function wrongCurrent(): DomainError {
  return new DomainError(WRONG_CURRENT_PASSWORD_MESSAGE, { status: 400, code: "wrong_password" });
}

export function createOwnPassword<Cookies>(deps: OwnPasswordDeps<Cookies>) {
  const now = deps.now ?? (() => new Date());

  /** 今のパスワードを持つ人。以前の土台の人は、決めるまで持たない人 */
  async function currentHolderOf(userId: string): Promise<PasswordHolder | null> {
    const holder = await deps.holderOfUser(userId);
    return holder?.kind === "former" ? null : holder;
  }

  /** パスワードをまだ持たない人がパスワードを足す */
  async function setOwnPassword(input: { userId: string; password: string }): Promise<void> {
    if (!(await deps.passwordOpenFor(input.userId))) throw new EmailPasswordClosedError();
    const password = checkRule(input.password);
    if (await currentHolderOf(input.userId)) throw new PasswordExistsError();
    const email = await deps.emailOf(input.userId);
    if (email === undefined) throw new DomainError("ユーザーが見つかりません", { status: 404 });
    if (!email) {
      throw new DomainError("パスワードを設定する前にメールアドレスを登録してください", { status: 400, code: "email_required" });
    }
    await deps.attachPassword({ userId: input.userId, email, password });
    deps.notifyLoginAdded(input.userId);
  }

  /** 今のパスワードを確かめて変える(今の端末はログインのまま) */
  async function changeOwnPassword(input: ChangeOwnPasswordInput & { cookies: Cookies; ip?: string }): Promise<void> {
    if (!(await deps.passwordOpenFor(input.userId))) throw new EmailPasswordClosedError();
    const newPassword = checkRule(input.newPassword);
    const holder = await currentHolderOf(input.userId);
    if (!holder) throw new DomainError("パスワードが設定されていません", { status: 400, code: "no_password" });

    if (holder.kind === "local") {
      if (!input.currentPassword || !(await deps.verifyLocalPassword(input.userId, input.currentPassword))) throw wrongCurrent();
    } else {
      const verified = input.currentIdToken ? await deps.verifyIdToken(input.currentIdToken) : null;
      const fresh = verified?.authTime != null && now().getTime() / 1000 - verified.authTime <= CURRENT_TOKEN_MAX_AGE_SECONDS;
      if (!verified || !fresh || verified.accountId !== holder.identity.subject || verified.issuer !== holder.identity.issuer) {
        throw wrongCurrent();
      }
    }

    await deps.setPassword(input.userId, newPassword);
    await deps.reissueSession({ holder, email: (await deps.emailOf(input.userId)) ?? null, cookies: input.cookies, ip: input.ip });
    deps.notifyPasswordChanged(input.userId);
  }

  return { setOwnPassword, changeOwnPassword };
}
