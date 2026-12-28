// src/app/api/me/connections/[provider]/route.ts
//
// 本人の提供元のつながりを解く(auth.account の removeMyConnection → connections removeConnection、D146 D54 (5) D112)。
// その提供元の用途の許可を全部外す(用途の項目の removed、鍵は送り箱で提供元の側で取り消す)。本人確認のやり直しは無い。
// 応答 200 { ok: true } / 404 つながりが無い / 409 最後のログインの方法(ほかのログインの方法を足すと解除できる)

import { accountConnectionsOf } from "@/domains/core/auth/services/server/account";
import { createMeRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

type Params = { provider: string };

export const DELETE = createMeRoute<Params>(
  {
    operation: "DELETE /api/me/connections/[provider]",
    operationType: "write",
  },
  async (_req, { user, params }) => {
    await accountConnectionsOf(connectionProviderRegistry).removeMyConnection({ userId: user.userId, provider: params.provider });
    return { ok: true };
  },
);
