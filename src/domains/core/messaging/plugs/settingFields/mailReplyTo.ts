// src/domains/core/messaging/plugs/settingFields/mailReplyTo.ts
// メールの共通設定: 返信先のアドレス(reply-to、D237)。空 = 付けない(返信は送信元のアドレスへ)。
// 設定の画面には出さない(ui なし): メッセージ管理の『共通設定』のモーダルが読み書きする(D242)

import { z } from "zod";

import type { SettingFieldDefinition } from "@/domains/core/setting/types/definition";

export const field = {
  schema: z.union([z.literal(""), z.string().trim().email("メールアドレスの形で入力してください")]).default(""),
} satisfies SettingFieldDefinition;
