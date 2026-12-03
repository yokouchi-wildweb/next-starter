// src/domains/core/auth/services/server/registrationTicket/cookie.ts
// 登録の券の Cookie(reg_ticket): httpOnly(画面の JS から読めない)・本番は secure・sameSite lax(提供元からの戻りのトップの GET にも付く)・
// path /・寿命 = 券の期限まで。置くのは券を開いたルート(『続ける』の POST・提供元の戻り)、読むのはフォームを送るルート

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { isDevelopment } from "@/lib/appEnv";

export const REG_TICKET_COOKIE = "reg_ticket";

/** 読む側(NextRequest.cookies など) */
export type TicketCookieReader = { get(name: string): { value: string } | undefined };

export function setTicketCookie(cookies: ResponseCookies, token: string, expiresAt: Date, now: Date = new Date()): void {
  cookies.set(REG_TICKET_COOKIE, token, {
    httpOnly: true,
    secure: !isDevelopment(),
    sameSite: "lax",
    path: "/",
    maxAge: Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000)),
  });
}

export function ticketTokenOf(cookies: TicketCookieReader): string | null {
  return cookies.get(REG_TICKET_COOKIE)?.value || null;
}

export function clearTicketCookie(cookies: ResponseCookies): void {
  cookies.set(REG_TICKET_COOKIE, "", { httpOnly: true, secure: !isDevelopment(), sameSite: "lax", path: "/", maxAge: 0 });
}
