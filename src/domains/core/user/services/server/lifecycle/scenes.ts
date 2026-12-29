// src/domains/core/user/services/server/lifecycle/scenes.ts
// 利用者の節目を場面(lib/scenes、D250)として宣言する: 節目 1 つ = 場面 1 つ(名前 "user.<節目>"、段 tx・afterCommit)。
// 項目は受け口 userLifecycle の 1 つの項目が節目ごとの段を持つ形のまま(生成の一覧)。lifecycleEntries が節目の段を場面の項目に写す

import { defineScene, type SceneDeclaration, type SceneEntry } from "@/lib/scenes";
import type { TransactionClient } from "@/lib/drizzle";

import type { UserLifecycleEvents, UserLifecycleItem, UserLifecycleMilestone, UserLifecycleStage } from "@/domains/core/user/types";

const STAGES = ["tx", "afterCommit"] as const;

/** 節目ごとの場面 */
export const userLifecycleScenes: { [M in UserLifecycleMilestone]: SceneDeclaration<UserLifecycleEvents[M]> } = {
  created: defineScene<UserLifecycleEvents["created"]>({ name: "user.created", stages: STAGES }),
  statusChanged: defineScene<UserLifecycleEvents["statusChanged"]>({ name: "user.statusChanged", stages: STAGES }),
  attributesChanged: defineScene<UserLifecycleEvents["attributesChanged"]>({ name: "user.attributesChanged", stages: STAGES }),
  cleanup: defineScene<UserLifecycleEvents["cleanup"]>({ name: "user.cleanup", stages: STAGES }),
  hardDeleting: defineScene<UserLifecycleEvents["hardDeleting"]>({ name: "user.hardDeleting", stages: STAGES }),
};

/** 一覧の 1 行(生成物の形のうち写しが読む欄) */
export type UserLifecycleListEntry = { domain: string | null; name: string; plug: UserLifecycleItem };

/** 項目の節目ごとの段(節目の名前で引くと、その節目の出来事の型の段になる) */
type StagesByMilestone = { [K in UserLifecycleMilestone]?: UserLifecycleStage<UserLifecycleEvents[K]> };

/** 一覧のうちその節目の段を持つ項目を、場面の項目(label "<ドメイン>/<名前>")に写す */
export function lifecycleEntries<M extends UserLifecycleMilestone>(
  list: readonly UserLifecycleListEntry[],
  milestone: M,
): SceneEntry<UserLifecycleEvents[M], TransactionClient>[] {
  return list.flatMap((entry) => {
    const stages: StagesByMilestone = entry.plug;
    const stage = stages[milestone] as UserLifecycleStage<UserLifecycleEvents[M]> | undefined;
    if (!stage) return [];
    return [
      {
        label: `${entry.domain ?? "-"}/${entry.name}`,
        item: {
          required: entry.plug.required,
          enabled: entry.plug.enabled,
          tx: stage.tx,
          afterCommit: stage.afterCommit,
        },
      },
    ];
  });
}
