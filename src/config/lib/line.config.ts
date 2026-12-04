// src/config/lib/line.config.ts
// LINE の設定の上書き(@lib-config/line)。キーと既定: src/lib/line/config.ts
// - 値は関数のまま(呼んだ時に読む。空 = 未設定): LINE ログインのチャネルの ID と秘密・提供者の ID(無ければログインの項目は出ない)、
//   Messaging API のチャネルのアクセストークンと秘密(無ければ送れない・webhook は受けない)、LIFF ID(任意)
import type { LineOverride } from "@/lib/line";

export default {
  loginChannelId: () => process.env.LINE_LOGIN_CHANNEL_ID,
  loginChannelSecret: () => process.env.LINE_LOGIN_CHANNEL_SECRET,
  // LINE の提供者(プロバイダー)の ID: 身元の発行元の範囲(LINE Developers の提供者の設定に出る番号)。無ければ LINE の項目は出ない
  providerId: () => process.env.LINE_PROVIDER_ID,
  messagingChannelAccessToken: () => process.env.LINE_MESSAGING_CHANNEL_ACCESS_TOKEN,
  messagingChannelSecret: () => process.env.LINE_MESSAGING_CHANNEL_SECRET,
  liffId: () => process.env.LIFF_ID,
} satisfies LineOverride;
