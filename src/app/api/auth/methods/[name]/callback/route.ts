// src/app/api/auth/methods/[name]/callback/route.ts

import { NextResponse } from "next/server";

import { completeLoginMethod } from "@/domains/core/auth/services/server/loginMethods";
import { getAppBaseUrl } from "@/lib/url";
import { getClientIp } from "@/lib/request";
import { createApiRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

type Params = { name: string };

/**
 * 外部ログイン(connectionProviders の項目 [name])の戻り: 流れの cookie と state を照らし、項目で身元を確かめてセッションを出し、戻り先へ送る。
 * 休会中は /reactivate、失敗は /login?login_error=<code>(流れは auth の completeLoginMethod)。知らない名前は 404
 */
export const GET = createApiRoute<Params, unknown, "public">(
  {
    operation: "GET /api/auth/methods/[name]/callback",
    // GET で書く(身元・セッション)。通常のメンテナンス中も通す（管理者・debugger がログインしてメンテナンスを解けるように）。
    // 厳しい段ではメンテナンスの画面へ（src/lib/routeFactory/README.md「メンテナンス中の書き込みの停止」）
    maintenance: { write: "pass", display: "page" },
    operationType: "write",
    access: "public",
    skipForDemo: false,
  },
  async (req, { params }) => {
    const ip = await getClientIp();
    const response = new NextResponse(null, { status: 302 });
    const { redirectTo } = await completeLoginMethod({
      registry: connectionProviderRegistry,
      name: params.name,
      query: req.nextUrl.searchParams,
      requestCookies: req.cookies,
      responseCookies: response.cookies,
      ip: ip ?? undefined,
    });
    // 戻り先はサイト内のパス。自分のオリジンは getAppBaseUrl(Host ヘッダからは作らない)
    response.headers.set("Location", new URL(redirectTo, getAppBaseUrl()).toString());
    return response;
  },
);
