// src/domains/core/user/services/server/wrappers/changeRole.ts

import { withAfterCommit } from "@/lib/drizzle";
import type { User } from "@/domains/core/user/entities";
import type { UserRoleType } from "@/domains/core/user/constants/role";
import { assertRoleEnabled, hasRoleProfile } from "@/domains/core/user/utils/roleHelpers";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { lifecycleBaseOf, runUserLifecycle } from "@/domains/core/user/services/server/lifecycle";
import { DomainError } from "@/lib/errors";
import { deleteProfile } from "@/domains/core/userProfile/services/server/operations/deleteProfile";
import { userBase } from "../userBase";

export type ChangeRoleInput = {
  userId: string;
  newRole: UserRoleType;
  reason?: string;
  deleteOldProfile?: boolean;
};

/**
 * ユーザーのロールを変更し、監査ログを記録する。
 * actor は AsyncLocalStorage 経由で routeFactory から自動注入される。
 */
export async function changeRole(input: ChangeRoleInput): Promise<User> {
  const { userId, newRole, reason, deleteOldProfile } = input;

  assertRoleEnabled(newRole);

  const currentUser = await userBase.get(userId);
  if (!currentUser) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }

  const beforeRole = currentUser.role;

  if (beforeRole === newRole) {
    throw new DomainError("現在と同じロールには変更できません", { status: 400 });
  }

  if (deleteOldProfile && beforeRole && hasRoleProfile(beforeRole)) {
    await deleteProfile(userId, beforeRole);
  }

  const updatePayload = { role: newRole } as Partial<User>;
  // 行の更新・節目 attributesChanged(role)・監査を 1 つの節目の TX で
  const updatedUser = await withAfterCommit(undefined, async (tx) => {
    const updated = await userBase.update(userId, updatePayload, tx);
    await runUserLifecycle("attributesChanged", { ...lifecycleBaseOf(updated), changed: ["role"] }, tx);

    await auditLogger.record({
      targetType: "user",
      targetId: userId,
      subjectUserId: userId,
      action: "user.role.changed",
      before: { role: beforeRole },
      after: { role: newRole, profileDeleted: deleteOldProfile ?? false },
      reason: reason ?? null,
      tx,
    });

    return updated;
  });

  return updatedUser;
}
