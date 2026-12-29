// src/domains/core/user/services/server/creation/createGuestDemoUser.ts

import { withAfterCommit } from "@/lib/drizzle";
import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { lifecycleBaseOf, runUserLifecycle } from "@/domains/core/user/services/server/lifecycle";
import { userBase } from "../userBase";
import { getPublicColumns } from "@/lib/crud/server";

/**
 * ゲストデモユーザーを作成する(ゲスト = isDemo かつメールなし・身元なし、demo の utils/guestDemoUser.ts)。
 * - email: null（匿名）
 * - isDemo: true
 */
export async function createGuestDemoUser(): Promise<User> {
  const values = await UserCoreSchema.parseAsync({
    role: "user",
    status: "active",
    isDemo: true,
    email: null,
    name: "デモユーザー",
  });

  // 行・状態の履歴(節目 statusChanged)・節目 created を 1 つの節目の TX で
  return withAfterCommit(undefined, async (tx) => {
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
