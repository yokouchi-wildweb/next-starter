// src/domains/core/auth/services/server/setAccountPassword.ts
//
// 管理者が利用者のパスワードを設定する(プロバイダー非依存の「このユーザーのパスワードをこれにする」。POST /api/admin/user/[userId]/password・dev-admin)。
// 保存先は users.provider_type で振り分ける(画面は保存先を知らない):
//   - local : 自前の資格(口 auth の local の操作がハッシュにし、user の localCredentials が書く)+ ロックアウトの数のリセットを 1 つの TX で
//   - email : 選んだ提供元(資格の操作の 3 段 ./credentials: 意図 → 提供元 → 意図を閉じる。DB に書く値は無いので ③ は閉じるだけ)
//   - その他: パスワードの概念が無いので 400(黙って成功しない)
// 設定の後は全セッションを失効させる(invalidateSessionsForUser、reason password_change)。

import { userService } from "@/domains/core/user/services/server/userService";
import { createLocalAuthOperations } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";

import { rethrowIfNotConfigured } from "./authPort";
import { credentialOps } from "./credentials";
import { createCredentialStore } from "./credentialStore";
import { invalidateSessionsForUser } from "./sessionInvalidation";

export async function setAccountPassword(userId: string, password: string): Promise<void> {
  const normalized = typeof password === "string" ? password.trim() : "";
  if (normalized.length === 0) {
    throw new DomainError("パスワードを入力してください", { status: 400 });
  }

  const user = await userService.get(userId);
  if (!user) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }

  switch (user.providerType) {
    case "local":
      // 管理者による再発行で即時に再ログインできるよう、ロックアウトの数も同じ TX で戻す
      await db.transaction(async (tx) => {
        const trx = tx as DbTransaction;
        await createLocalAuthOperations(createCredentialStore(trx)).updateAccount(user.providerUid, { password: normalized });
        await userService.clearLockState(userId, trx);
      });
      break;
    case "email":
      try {
        const intent = await credentialOps.setPassword({
          userId,
          account: { providerType: user.providerType, providerUid: user.providerUid },
          password: normalized,
        });
        await credentialOps.settle(intent, { userId });
      } catch (error) {
        rethrowIfNotConfigured(error);
        throw new DomainError("パスワードの更新に失敗しました", { status: 500 });
      }
      break;
    default:
      throw new DomainError("このユーザーの認証方式ではパスワードを変更できません", { status: 400 });
  }

  await invalidateSessionsForUser({ userId, providerUid: user.providerUid, reason: "password_change" });
}
