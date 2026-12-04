// src/app/api/auth/connections/[provider]/start/route.ts

import { NextResponse } from "next/server";

import { startConnection } from "@/domains/core/auth/services/server/connections";
import { createApiRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

type Params = { provider: string };

/**
 * 提供元(connectionProviders の項目 [provider])の流れを始める: 流れの cookie(state・nonce・PKCE・用途・種類)を置き、項目の認可の URL へ送る。
 * クエリ use = 用途(省略 = login)、intent = 入口(login | signup、省略 = login。登録の画面の入口は signup、D124)、redirect_after = 戻るサイト内のパス(省略・サイトの外は "/")。
 * セッションが無ければログイン(use は login だけ)、ログイン中ならその利用者に用途を足す。知らない提供元・使えない組は 404
 */
export const GET = createApiRoute<Params, unknown, "public">(
  {
    operation: "GET /api/auth/connections/[provider]/start",
    // 提供元へ送り出す GET。通常のメンテナンス中も通す（管理者・debugger がログインしてメンテナンスを解けるように）。
    // 厳しい段ではメンテナンスの画面へ（src/lib/routeFactory/README.md「メンテナンス中の書き込みの停止」）
    maintenance: { write: "pass", display: "page" },
    operationType: "read",
    access: "public",
  },
  async (req, { params, user }) => {
    const response = new NextResponse(null, { status: 302 });
    const { authorizationUrl } = await startConnection({
      registry: connectionProviderRegistry,
      providerName: params.provider,
      use: req.nextUrl.searchParams.get("use"),
      intent: req.nextUrl.searchParams.get("intent"),
      redirectAfter: req.nextUrl.searchParams.get("redirect_after"),
      sessionUserId: user?.userId ?? null,
      cookies: response.cookies,
    });
    response.headers.set("Location", authorizationUrl);
    return response;
  },
);
