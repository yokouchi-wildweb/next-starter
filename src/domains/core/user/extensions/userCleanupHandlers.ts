// 生成物・編集不可: pnpm generate extensions が src/domains/core/user/extensionPoints.ts から生成する
// userCleanupHandlers: 差す側の <ドメイン>/plugs/userCleanupHandlers/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const handler(並びは<差す側>/<名前> の順、常に読む: gate.plugs を掛けず項目の enabled で閉じる)

import type { UserCleanupItem } from "@/domains/core/user/services/server/cleanup";

export const userCleanupHandlers: { domain: string | null; name: string; requires: readonly string[]; plug: UserCleanupItem }[] = [];
