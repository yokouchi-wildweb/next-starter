// src/domains/core/auth/services/server/registrationTicket/fromSignupLink.ts
// 新規登録のリンクの『続ける』(D65 D77): リンクを使い切り、同じ取引で登録の券を開く(リンクの値が運んだ入口・行き先・招待を券へ)。
// 呼び手(POST /api/auth/links/continue)が返った token を setTicketCookie で押したブラウザに置く。
// 退会済みの判断・重複の確かめ直しは T69 がここに足す(GET では呼ばない)

import { db } from "@/lib/drizzle";

import { consumeLink } from "../verificationLinks";
import { openTicket } from "./bound";
import type { RegistrationTicket } from "./ticket";

export async function openTicketFromSignupLink(token: string): Promise<{ token: string; ticket: RegistrationTicket }> {
  return db.transaction(async (tx) => {
    const link = await consumeLink(token, "signup", tx);
    return openTicket(
      {
        email: link.email,
        entry: link.context.entry ?? "signup",
        destination: link.context.destination ?? null,
        marks: link.context.invite ? { invite: link.context.invite } : null,
      },
      tx,
    );
  });
}
