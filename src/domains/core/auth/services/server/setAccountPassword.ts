// src/domains/core/auth/services/server/setAccountPassword.ts
//
// 管理者が利用者のパスワードを設定する(プロバイダー非依存の「このユーザーのパスワードをこれにする」。POST /api/admin/user/[userId]/password・dev-admin)。
// 保存先は身元と資格の表で振り分ける(画面は保存先を知らない、02-6: users の古い列は読まない):
//   - 自前の身元(発行元 "local")を持つ: 自前の資格(口 auth の local の操作がハッシュにし、credentialStore が auth_password_credentials に書く)
//     + 資格の行のロックアウトの数のリセットを 1 つの TX で
//   - 選んだ実装のメールとパスワードのアカウント: 資格の操作の 3 段 ./credentials(意図 → 提供元 → 意図を閉じる。DB に書く値は無いので ③ は閉じるだけ)
//   - その他: パスワードの概念が無いので 400(黙って成功しない)
// パスワードは決まり(lib passwordHash の passwordRuleSchema、登録・再設定と同じ)で検査し、削らずに保存する(前は trim していた)。
// 設定の後は、そのメールのログインの失敗の数(./loginLimit.ts)を 0 に戻し、全セッションを失効させる(invalidateSessionsForUser、reason password_change)。

import { userService } from "@/domains/core/user/services/server/userService";
import { createLocalAuthOperations } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";
import { PASSWORD_REQUIRED_MESSAGE, passwordRuleSchema } from "@/lib/passwordHash";

import { rethrowIfNotConfigured } from "./authPort";
import { clearPasswordLockStateOfUser } from "./connections/store";
import { credentialOps } from "./credentials";
import { createCredentialStore } from "./credentialStore";
import { passwordAccountOf } from "./identity/passwordAccount";
import { localCredentialOf } from "./identity/identityReads";
import { clearLoginFailures } from "./loginLimit";
import { invalidateSessionsForUser } from "./sessionInvalidation";

export async function setAccountPassword(userId: string, password: string): Promise<void> {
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

  const local = await localCredentialOf(userId);
  if (local) {
    // 管理者による再発行で即時に再ログインできるよう、ロックアウトの数も同じ TX で戻す
    await db.transaction(async (tx) => {
      const trx = tx as DbTransaction;
      await createLocalAuthOperations(createCredentialStore(trx)).updateAccount(local.identity.subject, { password: normalized });
      await clearPasswordLockStateOfUser(userId, trx);
    });
  } else {
    let account;
    try {
      account = await passwordAccountOf(userId);
    } catch (error) {
      rethrowIfNotConfigured(error);
      throw new DomainError("パスワードの更新に失敗しました", { status: 500 });
    }
    if (!account) {
      throw new DomainError("このユーザーの認証方式ではパスワードを変更できません", { status: 400 });
    }
    try {
      const intent = await credentialOps.setPassword({ userId, account, password: normalized });
      await credentialOps.settle(intent, { userId });
    } catch (error) {
      rethrowIfNotConfigured(error);
      throw new DomainError("パスワードの更新に失敗しました", { status: 500 });
    }
  }

  if (user.email) await clearLoginFailures(user.email);
  await invalidateSessionsForUser({ userId, reason: "password_change" });
}
