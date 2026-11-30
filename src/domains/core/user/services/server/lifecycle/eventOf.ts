// src/domains/core/user/services/server/lifecycle/eventOf.ts
// 節目の出来事のどの節目にもある欄を行から作る(作った道 via は created だけ、作った所が渡す)

import type { UserLifecycleEventBase } from "@/domains/core/user/types";

export function lifecycleBaseOf(user: { id: string; isDemo: boolean | null }): UserLifecycleEventBase {
  return { userId: user.id, isDemo: user.isDemo === true };
}
