// src/domains/core/auth/services/server/emailPassword.ts
//
// メール + パスワードを誰が使えるか(D141 D142)の 1 か所の判断。スイッチ authConfig.userEmailPassword(既定 true)=
// 一般の利用者(ロールの区分が admin でない人)がメール + パスワードを使えるか: ログイン・メールでの新規登録・パスワードの再設定・本人のパスワードの設定 / 変更。
// 管理者(区分 admin)はスイッチに関わらずいつも使える(自前のパスワードのログイン・再設定)。
// パスワードの置き場は選んだ口 auth の実装(backend-selection.json の auth)で決まる:
// - local: 全ての区分が自前のパスワード(POST /api/auth/local/login)
// - firebase など: 管理者だけ自前のパスワード、一般の利用者のパスワードは選んだ実装の物(Firebase のパスワードのログイン)
// 読み手: localLogin(ownPasswordOpenFor)・firebaseSession(手段 pwd)・reset・account の本人のパスワード(emailPasswordOpenForUser)・
// signup の view / submit と POST /api/auth/links/signup(emailSignupOpen: 新規登録は一般の利用者を作るのでスイッチだけ)

import { getRoleCategory } from "@/domains/core/user/constants";
// user の集約 userService は読まない(reset が読む: 節目の生成リスト経由で auth ↔ user の値の輪になる。末端の finder から)
import { findUserById } from "@/domains/core/user/services/server/finders/findUserById";
import { authBackendStatus } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

import { authConfig } from "../../config";

/** 判断の材料(選んだ実装の名前とスイッチ)。省略 = 今の設定 */
export type EmailPasswordSetting = { selected: string; userEmailPassword: boolean };

function currentSetting(): EmailPasswordSetting {
  return { selected: authBackendStatus.selected, userEmailPassword: authConfig.userEmailPassword };
}

function isAdminCategory(role: string | null | undefined): boolean {
  return Boolean(role) && getRoleCategory(role as string) === "admin";
}

/** このロールの人がメール + パスワードを使えるか(管理者はいつも、一般の利用者はスイッチが入の時) */
export function emailPasswordOpenFor(role: string | null | undefined, setting: EmailPasswordSetting = currentSetting()): boolean {
  return isAdminCategory(role) || setting.userEmailPassword;
}

/** このロールの人が自前のパスワード(local の資格)でログインできるか(管理者はいつも、一般の利用者は local を選びスイッチが入の時) */
export function ownPasswordOpenFor(role: string | null | undefined, setting: EmailPasswordSetting = currentSetting()): boolean {
  return isAdminCategory(role) || (setting.selected === "local" && setting.userEmailPassword);
}

/** メールでの新規登録(一般の利用者を作る)が開いているか */
export function emailSignupOpen(setting: EmailPasswordSetting = currentSetting()): boolean {
  return setting.userEmailPassword;
}

/** 利用者のロールで emailPasswordOpenFor(居ない = false) */
export async function emailPasswordOpenForUser(userId: string): Promise<boolean> {
  const user = await findUserById(userId);
  return user ? emailPasswordOpenFor(user.role) : false;
}

/** メール + パスワードを一般の利用者に開いていない(403 email_password_closed) */
export class EmailPasswordClosedError extends DomainError {
  constructor() {
    super("メールアドレスとパスワードでのご利用は受け付けていません", { status: 403, code: "email_password_closed" });
    this.name = "EmailPasswordClosedError";
  }
}
