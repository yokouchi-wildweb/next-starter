// src/domains/core/auth/services/server/account/claimTicket.ts
//
// 『そのアカウントでログインしてつなぐ』(auth.account、D91 (c)): 外部ログインがメールの本登録済みに当たった時に開いた登録の券
// (入口 login、提供元の身元と届いた情報、./connections/login.ts)を、その後ログインした本人に結ぶ。提供元の画面はもう通らない。
// 券が無い・期限切れ・身元を持たない 400 ticket_invalid → 券の身元の提供元の、券が頼んだ用途(古い券は login だけ)のうち今も開いた組(login が要る)→
// addConnectionUses(1 つのつながり D146: 用途の許可・鍵(券が暗号にしたまま運んだ物)・情報の入れ物・新しく足したら auth.loginAdded。
// ほかの利用者の身元 409 held_by_other・1 人の上限 409 limit_reached)→ 券を消す(Cookie は呼び手が消す)

import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

import { connectionCatalogOf } from "../connections";
import { addConnectionUses } from "../connections/addUse";
import { ConnectionFlowError } from "../connections/flow/errors";
import { LOGIN_USE, unsealConnectionKeys } from "../connections/store";
import { closeTicket, readTicket } from "../registrationTicket";

export const TICKET_INVALID_FOR_CLAIM_MESSAGE = "つなぐ外部のアカウントの情報が見つからないか、期限が切れています。もう一度外部のアカウントでログインしてください。";

export const HELD_BY_OTHER_MESSAGE = "この外部のアカウントはほかの利用者につながっています。";
export const LIMIT_REACHED_MESSAGE = "この方法はこれ以上つなげません。";

function ticketInvalid(): DomainError {
  return new DomainError(TICKET_INVALID_FOR_CLAIM_MESSAGE, { status: 400, code: "ticket_invalid" });
}

/** 券の外部の身元をログイン中の本人に結ぶ。結んだ提供元の名前を返す */
export async function claimTicketIdentity(input: {
  userId: string;
  ticketToken: string | null;
  providers: ConnectionProviderRegistry;
}): Promise<{ provider: string }> {
  const ticket = await readTicket(input.ticketToken);
  if (!ticket?.identity) throw ticketInvalid();
  const provider = input.providers.findByIssuer(ticket.identity.issuer);
  if (!provider) throw ticketInvalid();
  const catalog = connectionCatalogOf(input.providers.list());
  const pairs = (ticket.identity.uses ?? [LOGIN_USE]).map((use) => catalog.find(provider.name, use)).filter((pair) => pair !== null);
  if (!pairs.some((pair) => pair.use === LOGIN_USE)) throw ticketInvalid();

  try {
    await addConnectionUses({
      userId: input.userId,
      provider,
      pairs,
      verified: {
        issuer: ticket.identity.issuer,
        subject: ticket.identity.subject,
        email: ticket.email,
        emailVerified: ticket.email !== null,
        displayName: typeof ticket.identity.received.name === "string" ? ticket.identity.received.name : null,
        authTime: null,
        received: ticket.identity.received,
        grantedScopes: ticket.identity.grantedScopes ?? null,
        keys: unsealConnectionKeys(ticket.identity.keys),
      },
    });
  } catch (error) {
    if (error instanceof ConnectionFlowError) {
      const message = error.code === "limit_reached" ? LIMIT_REACHED_MESSAGE : HELD_BY_OTHER_MESSAGE;
      throw new DomainError(message, { status: 409, code: error.code });
    }
    throw error;
  }
  await closeTicket(ticket.id);
  return { provider: provider.name };
}
