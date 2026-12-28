// src/domains/core/messaging/plugs/settingFields/mailFooterText.ts
// メールの共通設定: 全メール共通の末尾の文(D236 D237)。空 = 出さない(配信停止のリンクだけ)。改行はそのまま。
// 設定の画面には出さない(ui なし): メッセージ管理の『共通設定』のモーダルが読み書きする(D242)

import { z } from "zod";

import type { SettingFieldDefinition } from "@/domains/core/setting/types/definition";

export const field = {
  schema: z.string().max(2000).default(""),
} satisfies SettingFieldDefinition;
