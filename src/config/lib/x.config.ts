// src/config/lib/x.config.ts
// X の設定の上書き(@lib-config/x)。キーと既定: src/lib/x/config.ts
// - OAuth 2.0 のクライアントの ID と秘密は関数のまま(呼んだ時に読む。空 = 未設定で X の提供元の項目は出ない)
import type { XOverride } from "@/lib/x";

export default {
  oauthClientId: () => process.env.X_OAUTH2_CLIENT_ID,
  oauthClientSecret: () => process.env.X_OAUTH2_CLIENT_SECRET,
} satisfies XOverride;
