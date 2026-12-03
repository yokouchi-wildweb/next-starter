// src/app/api/auth/local/login/route.ts

import { NextResponse } from "next/server";

import { createApiRoute } from "@/wiring/apiRoute";
import { localLogin, RejoinRequiredError } from "@/domains/core/auth/services/server/localLogin";
import { setTicketCookie } from "@/domains/core/auth/services/server/registrationTicket";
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
    let result: Awaited<ReturnType<typeof localLogin>>;
    try {
      result = await localLogin({ ...body, ip: ip ?? undefined });
    } catch (error) {
      // 退会者が戻る(withdrawn rejoin): 登録の券の Cookie を置き、本登録フォームの道を返す(セッションは出さない)
      if (error instanceof RejoinRequiredError) {
        const rejoin = NextResponse.json({ message: error.message, code: error.code, ...(error.details as object) }, { status: 409 });
        setTicketCookie(rejoin.cookies, error.ticketToken, error.ticketExpiresAt);
        return rejoin;
      }
      throw error;
    }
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
