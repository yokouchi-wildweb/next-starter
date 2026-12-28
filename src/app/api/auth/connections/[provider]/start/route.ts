// src/app/api/auth/connections/[provider]/start/route.ts

import { NextResponse } from "next/server";

import { startConnection } from "@/domains/core/auth/services/server/connections";
import { createApiRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

type Params = { provider: string };

/**
 * 提供元(connectionProviders の項目 [provider])との 1 つのつながりの流れを始める(D146): 流れの cookie(state・nonce・PKCE・頼む用途・種類)を置き、
 * 項目の認可の URL へ送る。頼む用途 = その提供元の開いた用途(セッションが無い = 全部、ログイン中 = 本人の身元にまだ無い物だけ。無ければ提供元へ行かず戻り先へ)。
 * クエリ intent = 入口(login | signup、省略 = login。登録の画面の入口は signup、D124)、redirect_after = 戻るサイト内のパス(省略・サイトの外は "/")。
 * URL を作るのは auth の connectionStartUrl(services/client/connections.ts)。知らない提供元・開いた用途の無い提供元は 404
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
    const { location } = await startConnection({
      registry: connectionProviderRegistry,
      providerName: params.provider,
      intent: req.nextUrl.searchParams.get("intent"),
      redirectAfter: req.nextUrl.searchParams.get("redirect_after"),
      sessionUserId: user?.userId ?? null,
      cookies: response.cookies,
    });
    response.headers.set("Location", location);
    return response;
  },
);
