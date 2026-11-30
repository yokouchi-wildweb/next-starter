// src/domains/core/user/services/server/creation/console/createGeneralUser.ts

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { DomainError } from "@/lib/errors";
import { hasFirebaseErrorCode } from "@/lib/firebase";
import { getServerAuth } from "@/lib/firebase/server";
import { findSoftDeletedUser } from "@/domains/core/user/services/server/finders/findSoftDeletedUser";
import {
  assertUserNameAvailable,
  withUserNameGuard,
} from "@/domains/core/user/services/server/helpers/nameAvailability";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userBase } from "../../userBase";
import { restoreSoftDeletedUser } from "./restore";
import { getPublicColumns } from "@/lib/crud/server";
import { lifecycleBaseOf, runUserLifecycle, withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";

export type CreateGeneralUserInput = {
  name: string;
  email: string;
  localPassword: string;
  role?: string;
  [key: string]: unknown;
};

function validateInput(input: CreateGeneralUserInput): void {
  if (!input.email) {
    throw new DomainError("メールアドレスを入力してください");
  }

  if (!input.localPassword) {
    throw new DomainError("パスワードを入力してください");
  }
}

/**
 * 管理画面から一般ユーザーを作成する。
 * actor は AsyncLocalStorage 経由で routeFactory から自動注入される。
 */
export async function createGeneralUser(data: CreateGeneralUserInput): Promise<User> {
  validateInput(data);

  const role = data.role ?? "user";
  assertRoleEnabled(role);

  // Firebase Auth ユーザー作成前に表示名の重複を先行チェックする
  // (作成後に失敗すると孤児の Firebase アカウントが残るため。原子性は insert 時のガードで担保)
  await assertUserNameAvailable(data.name);

  // ソフトデリート済みユーザーを検索（Firebase Auth チェック前に実行）
  const softDeletedUser = await findSoftDeletedUser({
    providerType: "email",
    email: data.email,
  });

  if (softDeletedUser) {
    return restoreSoftDeletedUser({
      existingUser: softDeletedUser,
      name: data.name,
      localPassword: data.localPassword,
      role,
    });
  }

  const auth = getServerAuth();

  const firebaseUser = await (async () => {
    try {
      return await auth.createUser({
        email: data.email,
        password: data.localPassword,
        displayName: data.name || undefined,
      });
    } catch (error) {
      if (hasFirebaseErrorCode(error, "auth/email-already-exists")) {
        throw new DomainError("同じメールアドレスのユーザーが既に存在します", { status: 409 });
      }
      throw error;
    }
  })();

  const values = await UserCoreSchema.parseAsync({
    role,
    status: "active",
    providerType: "email",
    providerUid: firebaseUser.uid,
    localPassword: null,
    email: data.email,
    name: data.name,
  });

  // 行・状態の履歴(節目 statusChanged)・節目 created・監査を 1 つの節目の TX で
  const user = await withUserLifecycleTransaction(undefined, async (tx) => {
    const [created] = await withUserNameGuard({ name: values.name, tx }, (guardTx) =>
      (guardTx ?? tx).insert(UserTable).values(values).returning(getPublicColumns(UserTable)),
    );
    userBase.invalidateRequestMemo();

    await recordStatusTransition({
      userId: created.id,
      fromStatus: null,
      toStatus: "active",
      trigger: "admin_create",
      tx,
    });
    await runUserLifecycle("created", { ...lifecycleBaseOf(created), via: "admin" }, tx);

    await auditLogger.record({
      targetType: "user",
      targetId: created.id,
      subjectUserId: created.id,
      action: "user.created_by_admin",
      before: null,
      after: {
        role: created.role,
        status: created.status,
        email: created.email,
        name: created.name,
        providerType: created.providerType,
      },
      tx,
    });

    return created;
  });

  return user;
}
