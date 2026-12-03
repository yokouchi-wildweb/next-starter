// src/domains/core/user/services/server/creation/console/restore.ts

import type { User } from "@/domains/core/user/entities";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { DomainError } from "@/lib/errors";
import { withUserNameGuard } from "@/domains/core/user/services/server/helpers/nameAvailability";
import { lifecycleBaseOf, runUserLifecycle, withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { createHash } from "@/utils/hash";
import { userBase } from "../../userBase";
import { providerAccountItem } from "./providerAccount";

export type RestoreSoftDeletedUserInput = {
  existingUser: User;
  name: string;
  localPassword: string;
  role: string;
  isDemo?: boolean;
};

/**
 * ソフトデリート済みユーザーを復元し、新しい情報で更新する。
 * - deletedAt を null に戻す（restore）
 * - status を active に変更
 * - name、パスワード、role を更新
 * - 監査ログに「管理者からの再登録」として記録
 *
 * actor は AsyncLocalStorage 経由で routeFactory から自動注入される。
 */
export async function restoreSoftDeletedUser(data: RestoreSoftDeletedUserInput): Promise<User> {
  const { existingUser, name, localPassword, role, isDemo } = data;

  if (!existingUser.deletedAt) {
    throw new DomainError("このユーザーはソフトデリートされていません", { status: 400 });
  }

  const before = {
    role: existingUser.role,
    status: existingUser.status,
    email: existingUser.email,
    name: existingUser.name,
    providerType: existingUser.providerType,
    deletedAt: existingUser.deletedAt,
  };

  // メールとパスワードの提供元のアカウントの行は、パスワードを提供元に書く(受け口 userProviderAccount の項目、上流は auth。失敗は 500)。
  // 資格の操作の 3 段: 書く(①②)→ 復元と同じ取引で settle(③)。表示名は提供元に写さない
  const providerAccount = existingUser.providerType === "email" ? providerAccountItem() : null;
  const passwordIntent = providerAccount
    ? await providerAccount.setPassword({
        providerType: existingUser.providerType,
        providerUid: existingUser.providerUid,
        userId: existingUser.id,
        password: localPassword,
      })
    : null;

  const updatePayload: Partial<User> = {
    status: "active",
    name,
    role,
  };

  if (existingUser.providerType === "local") {
    updatePayload.localPassword = await createHash(localPassword);
  }

  if (isDemo !== undefined) {
    updatePayload.isDemo = isDemo;
  }

  // restore（deletedAt を null に）+ 新しい情報での更新 (表示名の一意性ガード込み)・状態の履歴(節目 statusChanged)・
  // 節目 created(管理者からの再登録)・監査を 1 つの節目の TX で
  const updatedUser = await withUserLifecycleTransaction(undefined, async (tx) => {
    const restored = await withUserNameGuard({ name, excludeUserId: existingUser.id, tx }, async (guardTx) => {
      await userBase.restore(existingUser.id, guardTx ?? tx);
      return userBase.update(existingUser.id, updatePayload, guardTx ?? tx);
    });

    await recordStatusTransition({
      userId: existingUser.id,
      fromStatus: existingUser.status,
      toStatus: "active",
      trigger: "admin_restore",
      tx,
    });
    await runUserLifecycle("created", { ...lifecycleBaseOf(restored), via: isDemo ? "demo" : "admin" }, tx);
    if (providerAccount && passwordIntent) await providerAccount.settle(passwordIntent, existingUser.id, tx);

    await auditLogger.record({
      targetType: "user",
      targetId: restored.id,
      subjectUserId: restored.id,
      action: "user.reregistered_by_admin",
      before,
      after: {
        role: restored.role,
        status: restored.status,
        email: restored.email,
        name: restored.name,
        providerType: restored.providerType,
        deletedAt: null,
      },
      reason: "管理者による再登録",
      tx,
    });

    return restored;
  });

  return updatedUser;
}
