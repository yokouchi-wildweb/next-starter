// src/domains/core/couponAttributionReward/plugs/walletHistoryReasonKeys/couponAttributionReward.ts
// クーポン帰属報酬(発行者への報酬)の付与。書き手: couponAttributionReward/services/server/grant.ts

import type { WalletReasonKeyItem } from "@/domains/core/walletHistory/types/reasonKey";

export const reasonKey: WalletReasonKeyItem = {
  key: "coupon_attribution_reward",
  label: "クーポン帰属報酬",
  category: "bonus",
  sortOrder: 20,
};
