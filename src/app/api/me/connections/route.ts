// src/app/api/me/connections/route.ts
//
// 本人の連携サービス(連携している外部アカウント)の一覧(auth.account の listConnections、D59)。
// 応答 200 { connections: [{ provider, label, displayName?, copiedAt?, uses: [{ name, grantedAt }], removable }] }
// (表示名は設定 connectionsDisplay.showNames が true の時だけ。メールは出さない)

import { accountConnectionsOf } from "@/domains/core/auth/services/server/account";
import { createMeRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

export const GET = createMeRoute(
  {
    operation: "GET /api/me/connections",
    operationType: "read",
  },
  async (_req, { user }) => ({ connections: await accountConnectionsOf(connectionProviderRegistry).listConnections(user.userId) }),
);
