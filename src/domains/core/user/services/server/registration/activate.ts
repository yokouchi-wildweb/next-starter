// src/domains/core/user/services/server/registration/activate.ts

import type { User } from "@/domains/core/user/entities";
import { UserActivationSchema } from "@/domains/core/user/entities/schema";
import type { UserRoleType } from "@/domains/core/user/constants";
import { withUserNameGuard } from "@/domains/core/user/services/server/helpers/nameAvailability";
import { withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userBase } from "../userBase";
import { DomainError } from "@/lib/errors";

/** 有効化可能なステータス */
const ACTIVATABLE_STATUSES = ["pending", "withdrawn"] as const;

export type ActivateInput = {
  role: UserRoleType;
  name: string;
  email: string | null;
  lastAuthenticatedAt: Date;
};

/**
 * 仮登録ユーザーを有効化する（DB更新）。
 * - pending/withdrawn → active への状態遷移のみ許可
 * - UserActivationSchema でバリデーション
 */
export async function activate(
  userId: string,
  input: ActivateInput,
): Promise<User> {
  const current = await userBase.get(userId);

  if (!current) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }

  if (!ACTIVATABLE_STATUSES.includes(current.status as (typeof ACTIVATABLE_STATUSES)[number])) {
    throw new DomainError("このユーザーは有効化できません", { status: 400 });
  }

  const result = await UserActivationSchema.safeParseAsync({
    ...input,
    status: "active",
  });

  if (!result.success) {
    const message = result.error.errors[0]?.message ?? "入力値が不正です";
    throw new DomainError(message, { status: 400 });
  }

  // 行の更新・状態の履歴(節目 statusChanged)を 1 つの節目の TX で
  const user = await withUserLifecycleTransaction(undefined, async (tx) => {
    const activated = await withUserNameGuard({ name: result.data.name, excludeUserId: userId, tx }, (guardTx) =>
      userBase.update(
        userId,
        {
          ...result.data,
          deletedAt: null,
        } as Parameters<typeof userBase.update>[1],
        guardTx ?? tx,
      ),
    );

    await recordStatusTransition({
      userId,
      fromStatus: current.status,
      toStatus: "active",
      trigger: "signup_activate",
      tx,
    });

    return activated;
  });

  return user;
}
