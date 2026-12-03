// src/domains/core/auth/plugs/messagingCategories/loginAdded.ts
// 上流のカテゴリー: ログインの方法を足した知らせ(種別 security)。auth.loginAdded

import type { MessageCategory } from "@/lib/messaging";

export const category: MessageCategory = {
  key: "loginAdded",
  label: "ログインの方法の追加",
  description: "外部のアカウント(LINE・X・Google など)をログインの方法として足した時のお知らせ",
  kind: "security",
  channels: ["email"],
};
