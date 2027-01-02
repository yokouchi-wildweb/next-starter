// src/domains/core/auth/services/server/setAccountPassword.ts
//
// 管理者が利用者のパスワードを設定する(プロバイダー非依存の「このユーザーのパスワードをこれにする」。POST /api/admin/user/[userId]/password・dev-admin)。
// 保存先は自前の資格だけ(身元の表で決める。画面は知らない):
//   - 自前の身元(発行元 "local")を持つ人と、以前の土台の人(./identity/formerAccount.ts): 自前の資格を書く(./identity/ownCredential.ts、
//     無ければ身元から作る。前の身元の行は残す)+ 資格の行のロックアウトの数のリセットを 1 つの TX で
//   - その他: パスワードの概念が無いので 400(黙って成功しない)
// パスワードは決まり(lib passwordHash の passwordRuleSchema、登録・再設定と同じ)で検査し、削らずに保存する(前は trim していた)。
// 設定の後は、そのメールのログインの失敗の数(./loginLimit.ts)を 0 に戻し、全セッションを失効させる(invalidateSessionsForUser、reason password_change)。

import { userService } from "@/domains/core/user/services/server/userService";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";
import { PASSWORD_REQUIRED_MESSAGE, passwordRuleSchema } from "@/lib/passwordHash";
import { hashPassword } from "@/lib/passwordHash/server";

import { clearPasswordLockStateOfUser } from "./connections/store";
import { formerAccountOf } from "./identity/formerAccount";
import { localCredentialOf, type CredentialAccount } from "./identity/identityReads";
import { giveOwnCredential } from "./identity/ownCredential";
import { clearLoginFailures } from "./loginLimit";
import { invalidateSessionsForUser } from "./sessionInvalidation";

/** 自前の資格を書き(無ければ身元から作り)、ロックアウトの数も同じ TX で戻す(設定の後すぐにログインできるように) */
async function writeOwnPassword(userId: string, password: string): Promise<CredentialAccount> {
  const hash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const trx = tx as DbTransaction;
    const { identity } = await giveOwnCredential({ userId, hash, overwrite: true }, trx);
    await clearPasswordLockStateOfUser(userId, trx);
    return identity;
  });
}

/** パスワードを設定し、そのパスワードでログインする身元を返す */
export async function setAccountPassword(userId: string, password: string): Promise<CredentialAccount> {
  // 値は削らずに決まり(lib passwordHash の passwordRuleSchema)で検査する: 登録・再設定・ログインと同じバイト列を保存する
  const checked = passwordRuleSchema.safeParse(password);
  if (!checked.success) {
    throw new DomainError(checked.error.errors[0]?.message ?? PASSWORD_REQUIRED_MESSAGE, { status: 400 });
  }
  const normalized = checked.data;

  const user = await userService.get(userId);
  if (!user) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }

  if (!(await localCredentialOf(userId)) && !(await formerAccountOf(userId))) {
    throw new DomainError("このユーザーの認証方式ではパスワードを変更できません", { status: 400 });
  }
  const identity = await writeOwnPassword(userId, normalized);

  if (user.email) await clearLoginFailures(user.email);
  await invalidateSessionsForUser({ userId, reason: "password_change" });
  return identity;
}
