// src/config/lib/google.config.ts
// Google の設定の上書き(@lib-config/google)。キーと既定: src/lib/google/config.ts
// - OAuth のクライアントの ID と秘密は関数のまま(呼んだ時に読む。空 = 未設定で Google の提供元の項目は出ない)
import type { GoogleOverride } from "@/lib/google";

export default {
  oauthClientId: () => process.env.GOOGLE_OAUTH_CLIENT_ID,
  oauthClientSecret: () => process.env.GOOGLE_OAUTH_CLIENT_SECRET,
} satisfies GoogleOverride;
