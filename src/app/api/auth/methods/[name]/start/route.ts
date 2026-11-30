// src/app/api/auth/methods/[name]/start/route.ts

import { NextResponse } from "next/server";

import { startLoginMethod } from "@/domains/core/auth/services/server/loginMethods";
import { createApiRoute } from "@/wiring/apiRoute";
import { loginMethodRegistry } from "@/wiring/authBackend";

type Params = { name: string };

/**
 * 外部ログイン(loginMethods の項目 [name])を始める: 流れの cookie(state・nonce・PKCE)を置き、項目の認可の URL へ送る。
 * クエリ redirect_after = ログインの後に戻るサイト内のパス(省略・サイトの外は "/")。知らない名前は 404
 */
export const GET = createApiRoute<Params, unknown, "public">(
  {
    operation: "GET /api/auth/methods/[name]/start",
    // ログインはメンテナンス中も通す（管理者・debugger がログインしてメンテナンスを解けるように）
    maintenance: "pass",
    operationType: "read",
    access: "public",
  },
  async (req, { params }) => {
    const response = new NextResponse(null, { status: 302 });
    const { authorizationUrl } = await startLoginMethod({
      registry: loginMethodRegistry,
      name: params.name,
      redirectAfter: req.nextUrl.searchParams.get("redirect_after"),
      cookies: response.cookies,
    });
    response.headers.set("Location", authorizationUrl);
    return response;
  },
);
