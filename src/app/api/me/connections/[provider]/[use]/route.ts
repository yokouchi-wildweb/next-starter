// src/app/api/me/connections/[provider]/[use]/route.ts
//
// 本人の提供元 × 用途の許可を外す(auth.account の removeMyConnectionUse → connections removeConnectionUse、D54 (5) D112)。
// 本人確認のやり直しは無い。鍵は送り箱で提供元の側で取り消す。応答 200 { ok: true } / 404 つながりが無い / 409 最後のログインの方法

import { accountConnectionsOf } from "@/domains/core/auth/services/server/account";
import { createMeRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

type Params = { provider: string; use: string };

export const DELETE = createMeRoute<Params>(
  {
    operation: "DELETE /api/me/connections/[provider]/[use]",
    operationType: "write",
  },
  async (_req, { user, params }) => {
    await accountConnectionsOf(connectionProviderRegistry).removeMyConnectionUse({ userId: user.userId, provider: params.provider, use: params.use });
    return { ok: true };
  },
);
