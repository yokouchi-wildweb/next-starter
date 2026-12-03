// src/app/api/auth/connections/[provider]/callback/route.ts

import { NextResponse } from "next/server";

import { completeConnection } from "@/domains/core/auth/services/server/connections";
import { getAppBaseUrl } from "@/lib/url";
import { getClientIp } from "@/lib/request";
import { createApiRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

type Params = { provider: string };

/**
 * 提供元(connectionProviders の項目 [provider])の戻り: 流れの cookie と state を照らし、項目で身元を確かめ、
 * ログインならセッションを出し、ログイン中に始めた流れならその利用者に用途の許可を足して、戻り先へ送る
 * (流れは auth の completeConnection)。失敗はログイン = /login?login_error=<code>、足す = 戻り先?connection_error=<code>。知らない提供元は 404
 */
export const GET = createApiRoute<Params, unknown, "public">(
  {
    operation: "GET /api/auth/connections/[provider]/callback",
    // GET で書く(身元・許可・セッション)。通常のメンテナンス中も通す（管理者・debugger がログインしてメンテナンスを解けるように）。
    // 厳しい段ではメンテナンスの画面へ（src/lib/routeFactory/README.md「メンテナンス中の書き込みの停止」）
    maintenance: { write: "pass", display: "page" },
    operationType: "write",
    access: "public",
    skipForDemo: false,
  },
  async (req, { params, user }) => {
    const ip = await getClientIp();
    const response = new NextResponse(null, { status: 302 });
    const { redirectTo } = await completeConnection({
      registry: connectionProviderRegistry,
      providerName: params.provider,
      query: req.nextUrl.searchParams,
      requestCookies: req.cookies,
      responseCookies: response.cookies,
      sessionUserId: user?.userId ?? null,
      ip: ip ?? undefined,
    });
    // 戻り先はサイト内のパス。自分のオリジンは getAppBaseUrl(Host ヘッダからは作らない)
    response.headers.set("Location", new URL(redirectTo, getAppBaseUrl()).toString());
    return response;
  },
);
