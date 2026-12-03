// src/app/api/me/connections/claim-ticket/route.ts
//
// 『そのアカウントでログインしてつなぐ』(auth.account の claimTicketIdentity、D91 (c))。外部ログインが本登録済みのメールに当たった時の
// 登録の券(Cookie reg_ticket、提供元の身元を持つ)を、その後ログインした本人に結び、券を消す(提供元の画面は通り直さない)。
// 応答 200 { provider } + Cookie を消す / 400 ticket_invalid(無い・期限切れ・身元なし)/ 409 held_by_other・limit_reached

import { NextResponse } from "next/server";

import { claimTicketIdentity } from "@/domains/core/auth/services/server/account";
import { clearTicketCookie, ticketTokenOf } from "@/domains/core/auth/services/server/registrationTicket";
import { createMeRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

export const POST = createMeRoute(
  {
    operation: "POST /api/me/connections/claim-ticket",
    operationType: "write",
  },
  async (req, { user }) => {
    const { provider } = await claimTicketIdentity({
      userId: user.userId,
      ticketToken: ticketTokenOf(req.cookies),
      providers: connectionProviderRegistry,
    });
    const response = NextResponse.json({ provider });
    clearTicketCookie(response.cookies);
    return response;
  },
);
