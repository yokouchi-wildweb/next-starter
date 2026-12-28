// src/domains/core/auth/plugs/messagingCategories/loginAdded.ts
// 上流のカテゴリー: ログインの方法を足した知らせ(種別 security)。auth.loginAdded

import type { MessageCategory } from "@/lib/messaging";

export const category: MessageCategory = {
  key: "loginAdded",
  label: "ログインの方法の追加",
  description: "外部サービスのアカウントをログインの方法として連携した時のお知らせ",
  kind: "security",
  channels: ["email"],
};
