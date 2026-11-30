// src/domains/core/user/services/server/creation/createIdentitylessUser.ts
// 身元(提供元のアカウント・自前の資格)を持たない利用者を作る user の公開の作り手(D15(a))。
// 対象: デモ・シミュレーターの利用者(自前の行でパスワードなし、例 providerUid "simulator:<uuid>")・管理の側だけの記録など、ログインの身元を持たない行。
// 身元を持つ利用者(ログインできる利用者)は auth の createWithIdentity が作る(ここは auth も提供元も呼ばない)。
// 行(表示名の規則)・状態の履歴・節目 created(via)・監査 user.created を 1 つの節目の TX で

import type { User, UserStatusTransitionTrigger } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { withUserNameGuard } from "@/domains/core/user/services/server/helpers/nameAvailability";
import { lifecycleBaseOf, runUserLifecycle, withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import { getPublicColumns, isPgUniqueViolation, type DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

import { userBase } from "../userBase";

/** 作った道(節目 created の via。身元を持たない行の道だけ) */
export type IdentitylessVia = "demo" | "seed" | "admin";

export type CreateIdentitylessUserInput = {
  name: string;
  /** 既定 "user" */
  role?: string;
  /** local = 自前の行(パスワードなし) / custom = アプリが決めた id の行 */
  providerType: "local" | "custom";
  /** 行の id の字面(例 "simulator:<uuid>"・"demo-user-<uuid>")。providerType の中で一意 */
  providerUid: string;
  /** 既定 false */
  isDemo?: boolean;
  via: IdentitylessVia;
  /** 呼び手の TX(無ければ節目の TX を自分で開く) */
  tx?: DbTransaction;
};

const TRIGGER_OF_VIA: Record<IdentitylessVia, UserStatusTransitionTrigger> = {
  demo: "demo_create",
  seed: "demo_create",
  admin: "admin_create",
};

/** 身元を持たない利用者を作る(status active・メールなし・パスワードなし)。同じ providerType と providerUid の行があれば 409 */
export async function createIdentitylessUser(input: CreateIdentitylessUserInput): Promise<User> {
  if (!input.providerUid.trim()) {
    throw new DomainError("利用者の id(providerUid)を指定してください");
  }
  const role = input.role ?? "user";
  assertRoleEnabled(role);

  const values = await UserCoreSchema.parseAsync({
    role,
    status: "active",
    providerType: input.providerType,
    providerUid: input.providerUid,
    isDemo: input.isDemo ?? false,
    email: null,
    localPassword: null,
    name: input.name,
  });

  return withUserLifecycleTransaction(input.tx, async (tx) => {
    let created: User;
    try {
      [created] = (await withUserNameGuard({ name: values.name, tx }, (guardTx) =>
        (guardTx ?? tx).insert(UserTable).values(values).returning(getPublicColumns(UserTable)),
      )) as User[];
    } catch (error) {
      if (isPgUniqueViolation(error)) throw new DomainError("同じ id の利用者が既に存在します", { status: 409 });
      throw error;
    }
    userBase.invalidateRequestMemo();

    await recordStatusTransition({
      userId: created.id,
      fromStatus: null,
      toStatus: "active",
      trigger: TRIGGER_OF_VIA[input.via],
      tx,
    });
    await runUserLifecycle("created", { ...lifecycleBaseOf(created), via: input.via }, tx);

    await auditLogger.record({
      targetType: "user",
      targetId: created.id,
      subjectUserId: created.id,
      action: "user.created",
      before: null,
      after: {
        role: created.role,
        status: created.status,
        name: created.name,
        providerType: created.providerType,
        isDemo: created.isDemo,
        via: input.via,
      },
      tx,
    });

    return created;
  });
}
