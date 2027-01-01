// src/domains/core/user/services/server/creation/console/createAdmin.ts

import { withAfterCommit } from "@/lib/drizzle";
import { randomUUID } from "crypto";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { DomainError } from "@/lib/errors";
import { passwordRuleSchema } from "@/lib/passwordHash";
import { hashPassword } from "@/lib/passwordHash/server";
import { assertEmailAvailability } from "@/domains/core/user/services/server/helpers/assertEmailAvailability";
import { withEmailUnique } from "@/domains/core/user/services/server/helpers/emailMatch";
import { withUserNameGuard } from "@/domains/core/user/services/server/helpers/nameAvailability";
import { findSoftDeletedUser } from "@/domains/core/user/services/server/finders/findSoftDeletedUser";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userBase } from "../../userBase";
import { restoreSoftDeletedUser } from "./restore";
import { getPublicColumns } from "@/lib/crud/server";
import { lifecycleBaseOf, runUserLifecycle } from "@/domains/core/user/services/server/lifecycle";
import { providerAccountItem } from "./providerAccount";

export type CreateAdminInput = {
  name: string;
  email: string;
  password: string;
  role?: string;
  [key: string]: unknown;
};

function validateInput(input: CreateAdminInput): void {
  if (!input.email) {
    throw new DomainError("メールアドレスを入力してください");
  }

  if (!input.password) {
    throw new DomainError("パスワードを入力してください");
  }
  const rule = passwordRuleSchema.safeParse(input.password);
  if (!rule.success) {
    throw new DomainError(rule.error.errors[0]?.message ?? "パスワードの形式が正しくありません");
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

  // ソフトデリート済みの管理者を検索。以前の土台のアカウントだけを持つ人も戻す
  const softDeleted = await findSoftDeletedUser({
    accounts: ["local", "former"],
    role,
    email: data.email,
  });

  if (softDeleted) {
    return restoreSoftDeletedUser({
      existingUser: softDeleted.user,
      name: data.name,
      password: data.password,
      role,
      account: softDeleted.account,
    });
  }

  const normalizedEmail = await assertEmailAvailability({
    email: data.email,
    errorMessage: "同じメールアドレスの管理者が既に存在します",
  });

  const values = await UserCoreSchema.parseAsync({
    role,
    status: "active",
    email: normalizedEmail,
    name: data.name,
  });
  // 自前の身元の subject(行の id とは別の値)とパスワードの資格のハッシュ
  const subject = randomUUID();
  const passwordHash = await hashPassword(data.password);

  // 行・状態の履歴(節目 statusChanged)・節目 created・監査を 1 つの節目の TX で
  const user = await withAfterCommit(undefined, async (tx) => {
    const [created] = await withEmailUnique(
      () =>
        withUserNameGuard({ name: values.name, tx }, (guardTx) =>
          (guardTx ?? tx).insert(UserTable).values(values).returning(getPublicColumns(UserTable)),
        ),
      "同じメールアドレスの管理者が既に存在します",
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
    // 自前の身元・用途 login の許可・パスワードの資格を同じ取引で(受け口 userProviderAccount、上流は auth)
    await providerAccountItem().linkLocalAccount({ userId: created.id, subject, passwordHash }, tx);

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
      },
      tx,
    });

    return created;
  });

  return user;
}
