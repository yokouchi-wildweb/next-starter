// src/domains/core/referralReward/constants/referralRewardField.ts

// このファイルは domain-config スクリプトによって自動生成されています。
// 手動での編集は変更が上書きされる可能性があるため推奨されません。

export const ReferralRewardStatusOptions = [
  { value: "pending", label: "保留" },
  { value: "fulfilled", label: "付与済" },
  { value: "failed", label: "失敗" },
  { value: "skipped", label: "付与しない" }
] as const;
