// src/config/lib/line.config.ts
// LINE の設定の上書き(@lib-config/line)。キーと既定: src/lib/line/config.ts
// - LINE ログインのチャネルの ID と秘密は関数のまま(呼んだ時に読む。空 = 未設定でログインの項目は出ない)
import type { LineOverride } from "@/lib/line";

export default {
  loginChannelId: () => process.env.LINE_LOGIN_CHANNEL_ID,
  loginChannelSecret: () => process.env.LINE_LOGIN_CHANNEL_SECRET,
} satisfies LineOverride;
