// src/domains/core/user/services/server/creation/createGuestDemoUser.ts

import { v4 as uuidv4 } from "uuid";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { lifecycleBaseOf, runUserLifecycle, withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { userBase } from "../userBase";
import { getPublicColumns } from "@/lib/crud/server";

const DEMO_USER_PROVIDER_TYPE = "custom";

/**
 * ゲストデモユーザーを作成する。
 * - providerType: "custom"
 * - email: null（匿名）
 * - isDemo: true
 */
export async function createGuestDemoUser(): Promise<User> {
  const providerUid = `demo-user-${uuidv4()}`;

  const values = await UserCoreSchema.parseAsync({
    role: "user",
    status: "active",
    providerType: DEMO_USER_PROVIDER_TYPE,
    providerUid,
    isDemo: true,
    email: null,
    localPassword: null,
    name: "デモユーザー",
  });

  // 行・状態の履歴(節目 statusChanged)・節目 created を 1 つの節目の TX で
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
