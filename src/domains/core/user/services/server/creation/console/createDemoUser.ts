// src/domains/core/user/services/server/creation/console/createDemoUser.ts

import { withAfterCommit } from "@/lib/drizzle";
import { randomUUID } from "crypto";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { hasRoleProfile, type UserRoleType } from "@/domains/core/user/constants";
import { DomainError } from "@/lib/errors";
import { assertEmailAvailability } from "@/domains/core/user/services/server/helpers/assertEmailAvailability";
import { withEmailUnique } from "@/domains/core/user/services/server/helpers/emailMatch";
import { hashPassword } from "@/lib/passwordHash/server";
import { findSoftDeletedUser } from "@/domains/core/user/services/server/finders/findSoftDeletedUser";
import { lifecycleBaseOf, runUserLifecycle } from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userProfileService } from "@/domains/core/userProfile/services/server/userProfileService";
import type { CreateDemoUserInput } from "../../../types";
import { userBase } from "../../userBase";
import { assertPasswordRule } from "./assertPasswordRule";
import { providerAccountItem } from "./providerAccount";
import { restoreSoftDeletedUser } from "./restore";
import { getPublicColumns, type DbTransaction } from "@/lib/crud/server";

/**
 * デモユーザーを登録する(管理者も一般の利用者も自前の資格: 自前の身元・login の許可・パスワードの資格を行と同じ取引で)。
 */
export async function createDemoUser(data: CreateDemoUserInput): Promise<User> {
  if (!data.email) {
    throw new DomainError("メールアドレスを入力してください");
  }

  const role = data.role as UserRoleType;
  const user = await createDemoAccount(data);

  // プロフィールを持つロールの場合、プロフィールデータを保存
  if (hasRoleProfile(role) && data.profileData) {
    await userProfileService.upsertProfile(user.id, role, data.profileData);
  }

  return user;
}

/** ログインのアカウントを持つデモの行を作る(同じメールのソフトデリート済みの行が在れば戻す) */
async function createDemoAccount(data: CreateDemoUserInput): Promise<User> {
  assertPasswordRule(data.password);

  // 以前の土台のアカウントだけを持つ人(former)は拾わない: 実在の人をデモとして戻さない(同じメールの 409)
  // ソフトデリート済みユーザーを検索
  const softDeleted = await findSoftDeletedUser({
    accounts: ["local"],
    role: data.role,
    email: data.email,
  });

  // ソフトデリート済みユーザーが存在する場合は再登録処理
  if (softDeleted) {
    return restoreSoftDeletedUser({
      existingUser: softDeleted.user,
      name: data.name,
      password: data.password,
      role: data.role,
      isDemo: true,
      account: softDeleted.account,
    });
  }

  // 1 メール 1 アカウント(D73)
  const normalizedEmail = await assertEmailAvailability({ email: data.email });

  const values = await UserCoreSchema.parseAsync({
    role: data.role,
    status: "active",
    email: normalizedEmail,
    name: data.name,
    isDemo: true,
  });
  // 自前の身元の subject(行の id とは別の値)とパスワードの資格のハッシュ
  const subject = randomUUID();
  const passwordHash = await hashPassword(data.password);

  // 自前の身元・用途 login の許可・パスワードの資格を行と同じ取引で(受け口 userProviderAccount、上流は auth)
  return insertDemoUser(values, (user, tx) => providerAccountItem().linkLocalAccount({ userId: user.id, subject, passwordHash }, tx));
}

/** 行・状態の履歴(節目 statusChanged)・節目 created を 1 つの節目の TX で */
function insertDemoUser(
  values: Awaited<ReturnType<typeof UserCoreSchema.parseAsync>>,
  settle: (user: User, tx: DbTransaction) => Promise<void>,
): Promise<User> {
  return withAfterCommit(undefined, async (tx) => {
    const [user] = await withEmailUnique(() => tx.insert(UserTable).values(values).returning(getPublicColumns(UserTable)));
    userBase.invalidateRequestMemo();

    await recordStatusTransition({
      userId: user.id,
      fromStatus: null,
      toStatus: "active",
      trigger: "demo_create",
      tx,
    });
    await runUserLifecycle("created", { ...lifecycleBaseOf(user), via: "demo" }, tx);
    await settle(user as User, tx);

    return user as User;
  });
}
