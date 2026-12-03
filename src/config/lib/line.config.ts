// src/config/lib/line.config.ts
// LINE の設定の上書き(@lib-config/line)。キーと既定: src/lib/line/config.ts
// - LINE ログインのチャネルの ID と秘密・提供者の ID は関数のまま(呼んだ時に読む。空 = 未設定でログインの項目は出ない)
import type { LineOverride } from "@/lib/line";

export default {
  loginChannelId: () => process.env.LINE_LOGIN_CHANNEL_ID,
  loginChannelSecret: () => process.env.LINE_LOGIN_CHANNEL_SECRET,
  // LINE の提供者(プロバイダー)の ID: 身元の発行元の範囲(LINE Developers の提供者の設定に出る番号)。無ければ LINE の項目は出ない
  providerId: () => process.env.LINE_PROVIDER_ID,
} satisfies LineOverride;
