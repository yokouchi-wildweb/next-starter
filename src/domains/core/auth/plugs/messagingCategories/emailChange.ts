// src/domains/core/auth/plugs/messagingCategories/emailChange.ts
// 上流のカテゴリー: メールアドレスの変更(種別 functional)。auth.emailChange・auth.emailChanged

import type { MessageCategory } from "@/lib/messaging";

export const category: MessageCategory = {
  key: "emailChange",
  label: "メールアドレスの変更",
  description: "新しいメールアドレスの確認と、古いアドレスへの変更の知らせ",
  kind: "functional",
  channels: ["email"],
};
