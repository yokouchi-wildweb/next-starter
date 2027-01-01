// src/domains/core/user/services/server/creation/console/createGeneralUser.ts

import { withAfterCommit } from "@/lib/drizzle";
import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { DomainError } from "@/lib/errors";
import { normalizeEmail } from "@/utils/normalizeEmail";
import { findSoftDeletedUser } from "@/domains/core/user/services/server/finders/findSoftDeletedUser";
import { generalAccountKind } from "@/domains/core/user/services/server/helpers/accountKind";
import {
  assertUserNameAvailable,
  withUserNameGuard,
} from "@/domains/core/user/services/server/helpers/nameAvailability";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userBase } from "../../userBase";
import { assertPasswordRule } from "./assertPasswordRule";
import { providerAccountItem } from "./providerAccount";
import { restoreSoftDeletedUser } from "./restore";
import { getPublicColumns } from "@/lib/crud/server";
import { lifecycleBaseOf, runUserLifecycle } from "@/domains/core/user/services/server/lifecycle";
import { assertEmailAvailability } from "@/domains/core/user/services/server/helpers/assertEmailAvailability";
import { withEmailUnique } from "@/domains/core/user/services/server/helpers/emailMatch";

export type CreateGeneralUserInput = {
  name: string;
  email: string;
  password: string;
  role?: string;
  [key: string]: unknown;
};

function validateInput(input: CreateGeneralUserInput): void {
  if (!input.email) {
    throw new DomainError("メールアドレスを入力してください");
  }

  assertPasswordRule(input.password);
}

/**
 * 管理画面から一般ユーザーを作成する。
 * actor は AsyncLocalStorage 経由で routeFactory から自動注入される。
 */
export async function createGeneralUser(input: CreateGeneralUserInput): Promise<User> {
  validateInput(input);
  // メールは正規化した値で比べて書く(D91 (a))
  const data = { ...input, email: normalizeEmail(input.email) };

  const role = data.role ?? "user";
  assertRoleEnabled(role);

  // 提供元のアカウントを作る前に表示名の重複を先行チェックする
  // (原子性は insert 時のガードで担保。insert が失敗したら作ったアカウントは消す)
  await assertUserNameAvailable(data.name);

  // ソフトデリート済みユーザーを検索（提供元のアカウントを作る前に実行）。以前の土台のアカウントだけを持つ人も戻す
  const softDeleted = await findSoftDeletedUser({
    accounts: [generalAccountKind(), "former"],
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

  // 1 メール 1 アカウント(D73): 提供元のアカウントを作る前に確かめる
  await assertEmailAvailability({ email: data.email });

  // 提供元のアカウントは受け口 userProviderAccount の項目(上流は auth)が作る(同じメールは 409・ほか 500)。
  // 資格の操作の 3 段: 作成(①②)→ 行と同じ取引で settle(③)。表示名は提供元に写さない
  const providerAccount = providerAccountItem();
  const account = await providerAccount.create({
    email: data.email,
    password: data.password,
  });

  // 行・状態の履歴(節目 statusChanged)・節目 created・監査を 1 つの節目の TX で
  const insert = async () => {
    const values = await UserCoreSchema.parseAsync({
      role,
      status: "active",
      email: data.email,
      name: data.name,
    });
    return withAfterCommit(undefined, async (tx) => {
      const [created] = await withEmailUnique(() =>
        withUserNameGuard({ name: values.name, tx }, (guardTx) =>
          (guardTx ?? tx).insert(UserTable).values(values).returning(getPublicColumns(UserTable)),
        ),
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
      await providerAccount.settle(account, created.id, tx);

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
  };

  try {
    return await insert();
  } catch (error) {
    // 行が無いアカウントを提供元に残さない(元の誤りを返す)
    await providerAccount.remove(account);
    throw error;
  }
}
