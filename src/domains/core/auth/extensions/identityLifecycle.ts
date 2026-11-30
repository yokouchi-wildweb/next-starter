// 生成物・編集不可: pnpm generate extensions が src/domains/core/auth/extensionPoints.ts から生成する
// identityLifecycle: 差す側の <ドメイン>/plugs/identityLifecycle/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const item(並びは<差す側>/<名前> の順、常に読む: gate.plugs を掛けず項目の enabled で閉じる)

import type { IdentityLifecycleItem } from "@/domains/core/auth/types";

export const identityLifecycle: { domain: string | null; name: string; requires: readonly string[]; plug: IdentityLifecycleItem }[] = [];
