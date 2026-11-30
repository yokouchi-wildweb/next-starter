// src/domains/core/user/services/server/registration/setPending.ts

import type { User } from "@/domains/core/user/entities";
import { UserPreRegistrationSchema } from "@/domains/core/user/entities/schema";
import type { UserProviderType } from "@/domains/core/user/types";
import { lifecycleBaseOf, runUserLifecycle, withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userBase } from "../userBase";
import { DomainError } from "@/lib/errors";

/** 仮登録可能なステータス */
const PRE_REGISTRABLE_STATUSES = ["pending", "withdrawn"] as const;

export type CreatePendingInput = {
  providerType: UserProviderType;
  providerUid: string;
  email: string | null;
  lastAuthenticatedAt: Date;
  signupIp?: string;
};

/**
 * 仮登録ユーザーを作成または更新する（DB操作）。
 * - 新規ユーザー → INSERT
 * - withdrawn/pending → UPDATE（pending に戻す）
 * - UserPreRegistrationSchema でバリデーション
 */
export async function setPending(
  input: CreatePendingInput,
  existingUser: User | null,
): Promise<User> {
  // 既存ユーザーがいる場合、仮登録可能な状態かチェック
  if (
    existingUser &&
    !PRE_REGISTRABLE_STATUSES.includes(existingUser.status as (typeof PRE_REGISTRABLE_STATUSES)[number])
  ) {
    throw new DomainError("このユーザーは仮登録できません", { status: 400 });
  }

  const result = await UserPreRegistrationSchema.safeParseAsync({
    ...input,
    role: "user",
    status: "pending",
  });

  if (!result.success) {
    const message = result.error.errors[0]?.message ?? "入力値が不正です";
    throw new DomainError(message, { status: 400 });
  }

  const upsertData = {
    ...result.data,
    localPassword: null,
    name: null,
    deletedAt: null,
    // 新規登録の場合はsignupIpを記録
    ...(input.signupIp ? { signupIp: input.signupIp } : {}),
  } as unknown as Parameters<typeof userBase.upsert>[0];

  // 行・状態の履歴(節目 statusChanged)・新規なら節目 created(via signup)を 1 つの節目の TX で
  const user = await withUserLifecycleTransaction(undefined, async (tx) => {
    const upserted = await userBase.upsert(
      upsertData,
      { conflictFields: ["providerType", "providerUid"] as any },
      tx,
    );

    // 新規 INSERT は null→pending、再入会は withdrawn→pending。
    // 既存 pending の再仮登録（pending→pending）はヘルパー側で no-op
    await recordStatusTransition({
      userId: upserted.id,
      fromStatus: existingUser?.status ?? null,
      toStatus: "pending",
      trigger: "signup_pre_register",
      tx,
    });
    if (!existingUser) {
      await runUserLifecycle("created", { ...lifecycleBaseOf(upserted), via: "signup" }, tx);
    }

    return upserted;
  });

  return user;
}
