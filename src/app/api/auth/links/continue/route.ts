// src/app/api/auth/links/continue/route.ts
//
// 新規登録のリンクの『続ける』(D65: リンクを開いただけでは使わず、着地の画面のボタンの POST だけが使い切る)。
// リンクを使い切って登録の券を開き、押したブラウザに httpOnly の Cookie reg_ticket を置く(D91 (b))。
// 応答 200 { next: 本登録のフォームの道, destination } / 無い・使用済み・期限切れ 400 { message, code: "link_invalid" }。
// 再設定のリンクはここでは使わない(POST /api/auth/password/reset が新しいパスワードと一緒に使う)

import { NextResponse } from "next/server";
import { z } from "zod";

import { authConfig } from "@/domains/auth/config";
import { openTicketFromSignupLink, setTicketCookie } from "@/domains/core/auth/services/server/registrationTicket";
import { createApiRoute } from "@/wiring/apiRoute";

const RequestSchema = z.object({ token: z.string().min(1).max(512) });

export const POST = createApiRoute(
  {
    operation: "POST /api/auth/links/continue",
    operationType: "write",
    access: "public",
    skipForDemo: true,
    rateLimit: "signupEmail",
  },
  async (req) => {
    const parsed = RequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ message: "リンクが不正です", code: "link_invalid" }, { status: 400 });
    }
    const { token, ticket } = await openTicketFromSignupLink(parsed.data.token);
    const response = NextResponse.json({ next: authConfig.signup.afterVerificationPath, destination: ticket.destination });
    setTicketCookie(response.cookies, token, ticket.expiresAt);
    return response;
  },
);
