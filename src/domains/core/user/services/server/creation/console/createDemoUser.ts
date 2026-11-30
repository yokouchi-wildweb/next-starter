// src/domains/core/user/services/server/creation/console/createDemoUser.ts

import { randomUUID } from "crypto";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import {
  getRoleCategory,
  hasRoleProfile,
  type UserRoleType,
} from "@/domains/core/user/constants";
import { DomainError } from "@/lib/errors";
import { hasFirebaseErrorCode } from "@/lib/firebase";
import { getServerAuth } from "@/lib/firebase/server";
import { assertEmailAvailability } from "@/domains/core/user/services/server/helpers/assertEmailAvailability";
import { findSoftDeletedUser } from "@/domains/core/user/services/server/finders/findSoftDeletedUser";
import { lifecycleBaseOf, runUserLifecycle, withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userProfileService } from "@/domains/core/userProfile/services/server/userProfileService";
import type { CreateDemoUserInput } from "../../../types";
import { userBase } from "../../userBase";
import { restoreSoftDeletedUser } from "./restore";
import { getPublicColumns } from "@/lib/crud/server";

/**
 * デモユーザーを登録する。
 * - adminカテゴリ: ローカル認証（providerType: "local"）
 * - userカテゴリ: Firebase メール認証（providerType: "email"）
 */
export async function createDemoUser(data: CreateDemoUserInput): Promise<User> {
  if (!data.email) {
    throw new DomainError("メールアドレスを入力してください");
  }

  const role = data.role as UserRoleType;
  const category = getRoleCategory(role);

  // カテゴリに応じてユーザーを作成
  const user =
    category === "admin"
      ? await createDemoAdmin(data)
      : await createDemoGeneralUser(data);

  // プロフィールを持つロールの場合、プロフィールデータを保存
  if (hasRoleProfile(role) && data.profileData) {
    await userProfileService.upsertProfile(user.id, role, data.profileData);
  }

  return user;
}

async function createDemoAdmin(data: CreateDemoUserInput): Promise<User> {
  if (!data.localPassword || data.localPassword.length < 8) {
    throw new DomainError("パスワードは8文字以上で入力してください");
  }

  // ソフトデリート済みユーザーを検索
  const softDeletedUser = await findSoftDeletedUser({
    providerType: "local",
    email: data.email,
  });

  // ソフトデリート済みユーザーが存在する場合は再登録処理
  if (softDeletedUser) {
    return restoreSoftDeletedUser({
      existingUser: softDeletedUser,
      name: data.name,
      localPassword: data.localPassword,
      role: data.role,
      isDemo: true,
    });
  }

  const normalizedEmail = await assertEmailAvailability({
    providerType: "local",
    email: data.email,
    errorMessage: "同じメールアドレスのユーザーが既に存在します",
  });

  const values = await UserCoreSchema.parseAsync({
    role: data.role,
    status: "active",
    providerType: "local",
    providerUid: randomUUID(),
    localPassword: data.localPassword,
    email: normalizedEmail,
    name: data.name,
    isDemo: true,
  });

  return insertDemoUser(values);
}

async function createDemoGeneralUser(data: CreateDemoUserInput): Promise<User> {
  if (!data.localPassword || data.localPassword.length < 8) {
    throw new DomainError("パスワードは8文字以上で入力してください");
  }

  // ソフトデリート済みユーザーを検索（Firebase Authチェック前に実行）
  const softDeletedUser = await findSoftDeletedUser({
    providerType: "email",
    email: data.email,
  });

  // ソフトデリート済みユーザーが存在する場合は再登録処理
  if (softDeletedUser) {
    return restoreSoftDeletedUser({
      existingUser: softDeletedUser,
      name: data.name,
      localPassword: data.localPassword,
      role: data.role,
      isDemo: true,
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
    role: data.role,
    status: "active",
    providerType: "email",
    providerUid: firebaseUser.uid,
    localPassword: null,
    email: data.email,
    name: data.name,
    isDemo: true,
  });

  return insertDemoUser(values);
}

/** 行・状態の履歴(節目 statusChanged)・節目 created を 1 つの節目の TX で */
function insertDemoUser(values: Awaited<ReturnType<typeof UserCoreSchema.parseAsync>>): Promise<User> {
  return withUserLifecycleTransaction(undefined, async (tx) => {
    const [user] = await tx.insert(UserTable).values(values).returning(getPublicColumns(UserTable));
    userBase.invalidateRequestMemo();

    await recordStatusTransition({
      userId: user.id,
      fromStatus: null,
      toStatus: "active",
      trigger: "demo_create",
      tx,
    });
    await runUserLifecycle("created", { ...lifecycleBaseOf(user), via: "demo" }, tx);

    return user as User;
  });
}
