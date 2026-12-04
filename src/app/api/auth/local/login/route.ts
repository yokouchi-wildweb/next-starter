// src/app/api/auth/local/login/route.ts

import { NextResponse } from "next/server";

import { createApiRoute } from "@/wiring/apiRoute";
import { localLogin } from "@/domains/core/auth/services/server/localLogin";
import { issueSessionCookie } from "@/domains/core/auth/services/server/session/issueSessionCookie";
import { getClientIp } from "@/lib/request";

export const POST = createApiRoute(
  {
    operation: "POST /api/auth/local/login",
    // ログインはメンテナンス中も通す（管理者・debugger がログインしてメンテナンスを解けるように）
    maintenance: "pass",
    operationType: "write",
    access: "public",
    skipForDemo: false,
    rateLimit: "login",
    rateLimitSubnet: "loginSubnet",
  },
  async (req) => {
    const body = await req.json();
    const ip = await getClientIp();
    // 退会者は 403 account_unavailable(D124、サービスが投げる。券もセッションも出さない)
    const result = await localLogin({ ...body, ip: ip ?? undefined });
    const { user, accountId, session, requiresReactivation, firebaseCustomToken } = result;

    const response = NextResponse.json({
      user,
      accountId,
      session: {
        expiresAt: session.expiresAt.toISOString(),
      },
      requiresReactivation,
      firebaseCustomToken,
    });

    issueSessionCookie({
      cookies: response.cookies,
      token: session.token,
      expiresAt: session.expiresAt,
      maxAge: session.maxAge,
    });

    return response;
  },
);
