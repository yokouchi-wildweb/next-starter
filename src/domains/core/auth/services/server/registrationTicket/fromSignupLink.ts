// src/domains/core/auth/services/server/registrationTicket/fromSignupLink.ts
// 新規登録のリンクの『続ける』(D65 D77): リンクを使い切り、同じ取引で登録の券を開く(リンクの値が運んだ入口・行き先・招待を券へ)。
// 本人を確かめた所なので、ここで相手を決め直す(../signup/target.ts): 本登録済み → 409 already_registered(リンクは使わずに戻る)/
// 退会者 → 1 か所の判断(refuse = 403 withdrawn_refused)。呼び手(POST /api/auth/links/continue)が返った token を
// setTicketCookie で押したブラウザに置く(GET では呼ばない)

import { db } from "@/lib/drizzle";

import { resolveSignupTarget } from "../signup/bound";
import { consumeLink } from "../verificationLinks";
import { openTicket } from "./bound";
import type { RegistrationTicket } from "./ticket";

export async function openTicketFromSignupLink(
  token: string,
  options: { providers: readonly { name: string; issuer: string; label: string }[] },
): Promise<{ token: string; ticket: RegistrationTicket }> {
  return db.transaction(async (tx) => {
    const link = await consumeLink(token, "signup", tx);
    await resolveSignupTarget({ email: link.email, identity: null, providers: options.providers, ticketOpenedAt: null, tx });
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
