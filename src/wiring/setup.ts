// 生成物・編集不可: pnpm generate extensions が src/lib/setup/extensionPoints.ts から生成する
// setupCards: 差す側の <ドメイン>/plugs/setupCards/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const card(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { SetupCard } from "@/lib/setup/points";

export const setupCards: { domain: string | null; name: string; requires: readonly string[]; plug: SetupCard }[] = [];
