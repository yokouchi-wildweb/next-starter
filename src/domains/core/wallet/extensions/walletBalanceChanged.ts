// 生成物・編集不可: pnpm generate extensions が src/domains/core/wallet/extensionPoints.ts から生成する
// walletBalanceChanged: 差す側の <ドメイン>/plugs/walletBalanceChanged/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const item(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { WalletBalanceChangedItem } from "@/domains/core/wallet/types/balanceChanged";

export const walletBalanceChanged: { domain: string | null; name: string; requires: readonly string[]; plug: WalletBalanceChangedItem }[] = [];
