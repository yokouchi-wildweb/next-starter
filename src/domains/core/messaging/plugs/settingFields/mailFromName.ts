// src/domains/core/messaging/plugs/settingFields/mailFromName.ts
// メールの共通設定: 差出人の名前(D237)。空 = 設定ファイルの名前(lib mail の defaultFromName)。
// 設定の画面には出さない(ui なし): メッセージ管理の『共通設定』のモーダルが読み書きする(D242)。メールのヘッダに入るので改行を断る

import { z } from "zod";

import type { SettingFieldDefinition } from "@/domains/core/setting/types/definition";

export const field = {
  schema: z
    .string()
    .trim()
    .max(80)
    .regex(/^[^\r\n]*$/, "改行は使えません")
    .default(""),
} satisfies SettingFieldDefinition;
