// src/domains/core/user/services/server/creation/seedCreate.ts
// シード(src/domains/core/user/seed.ts、pnpm ops db seed)の行を入れる入口。デモの利用者だけを作る。
// ふつうの create は管理画面の作成(Firebase Auth にも作る)なので、シードからは使わない(ランナーは seedCreate があれば先に使う)。
// - 作るのは isDemo の利用者だけ(身元なし・パスワードなし・status active)。ログインできる利用者は作らない
// - 状態の履歴は recordStatusTransition(demo_create)で残す(user_status_history の決まり)。節目 created(via seed)も同じ TX

import { withAfterCommit } from "@/lib/drizzle";
import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { lifecycleBaseOf, runUserLifecycle } from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { getPublicColumns } from "@/lib/crud/server";
import { withEmailUnique } from "@/domains/core/user/services/server/helpers/emailMatch";
import { DomainError } from "@/lib/errors";

import { userBase } from "../userBase";

export type SeedUserInput = {
  name: string;
  email?: string | null;
  role?: string;
  [key: string]: unknown;
};

/** シードの行(デモの利用者)を入れる。isDemo は true に固定する(身元は作らない) */
export async function seedCreate(input: SeedUserInput): Promise<User> {
  if (input.isDemo === false) {
    throw new DomainError("シードで作れる利用者はデモの利用者(isDemo: true)だけです");
  }
  const values = await UserCoreSchema.parseAsync({
    role: input.role ?? "user",
    status: "active",
    isDemo: true,
    email: input.email ?? null,
    name: input.name,
  });

  // 行・状態の履歴(節目 statusChanged)・節目 created を 1 つの節目の TX で
  return withAfterCommit(undefined, async (tx) => {
    const [user] = await withEmailUnique(() => tx.insert(UserTable).values(values).returning(getPublicColumns(UserTable)));
    userBase.invalidateRequestMemo();

    await recordStatusTransition({ userId: user.id, fromStatus: null, toStatus: "active", trigger: "demo_create", tx });
    await runUserLifecycle("created", { ...lifecycleBaseOf(user), via: "seed" }, tx);

    return user as User;
  });
}
