// src/domains/core/user/services/server/creation/console/createAdmin.ts

import { randomUUID } from "crypto";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { DomainError } from "@/lib/errors";
import { assertEmailAvailability } from "@/domains/core/user/services/server/helpers/assertEmailAvailability";
import { withUserNameGuard } from "@/domains/core/user/services/server/helpers/nameAvailability";
import { findSoftDeletedUser } from "@/domains/core/user/services/server/finders/findSoftDeletedUser";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userBase } from "../../userBase";
import { restoreSoftDeletedUser } from "./restore";
import { getPublicColumns } from "@/lib/crud/server";
import { lifecycleBaseOf, runUserLifecycle, withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { providerAccountItem } from "./providerAccount";

export type CreateAdminInput = {
  name: string;
  email: string;
  localPassword: string;
  role?: string;
  [key: string]: unknown;
};

function validateInput(input: CreateAdminInput): void {
  if (!input.email) {
    throw new DomainError("メールアドレスを入力してください");
  }

  if (!input.localPassword) {
    throw new DomainError("パスワードを入力してください");
  }
}

/**
 * 管理者ユーザーを作成する。
 * actor は AsyncLocalStorage 経由で routeFactory から自動注入される。
 */
export async function createAdmin(data: CreateAdminInput): Promise<User> {
  validateInput(data);

  const role = data.role ?? "admin";
  assertRoleEnabled(role);

  const softDeletedUser = await findSoftDeletedUser({
    account: "local",
    email: data.email,
  });

  if (softDeletedUser) {
    return restoreSoftDeletedUser({
      existingUser: softDeletedUser,
      name: data.name,
      localPassword: data.localPassword,
      role,
      account: "local",
    });
  }

  const normalizedEmail = await assertEmailAvailability({
    account: "local",
    email: data.email,
    errorMessage: "同じメールアドレスの管理者が既に存在します",
  });

  const values = await UserCoreSchema.parseAsync({
    role,
    status: "active",
    providerType: "local",
    providerUid: randomUUID(),
    localPassword: data.localPassword,
    email: normalizedEmail,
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
    // 自前の身元・用途 login の許可・パスワードの資格を同じ取引で(受け口 userProviderAccount、上流は auth。古い列も上で書いた、D29)
    await providerAccountItem().linkLocalAccount(
      { userId: created.id, subject: values.providerUid, passwordHash: values.localPassword as string },
      tx,
    );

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
