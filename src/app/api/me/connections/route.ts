// src/app/api/me/connections/route.ts
//
// 本人の連携サービスの一覧(auth.account の listConnections、D146 D147 D150 D59): 開いた提供元を 1 行ずつ。
// 応答 200 { connections: [{ provider, label, connected, displayName?, soleLogin, stops: [{ use, label }], missing, inAppBrowserUsable }] }
// (表示名は設定 connectionsDisplay.showNames が true の時だけ。メール・日付は出さない)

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
