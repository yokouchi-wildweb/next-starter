// src/domains/core/auth/services/server/signup/view.ts
//
// 本登録フォームの見せ方(GET /api/auth/signup/ticket、画面は指令 30)。登録の券(Cookie)から、フォームに出す値を返す。
// - email: 確かめたメール(表示だけ、書き換えさせない D76)/ entry・method・provider: 入口と本人確認の方法
// - initialName: 外部 = 提供元が返した名前(D42)/ ほか空。退会者の戻りも普通の登録と同じ(前の名前は使わない、D124)
// - rejoin: 退会者の戻り(同じ users.id に戻す。フォームは普通の本登録フォーム、規約も取り直す D123 D124)
// - needsPassword: メールで登録する時だけ(D89)/ consents: 同意を取る文書と版(legal、表示と記録が同じ値)
// メールの券(身元の無い券)はスイッチ userEmailPassword が切なら 403 email_password_closed(../emailPassword.ts、新規登録はスイッチだけで決める)
// 券を開いた後に状態が変わっていれば(別の画面で登録を済ませた・退会した等)、相手の判断(./target.ts)の誤りをそのまま返す

import { currentConsentVersions } from "@/domains/core/legal/services/server";

import { EmailPasswordClosedError, emailSignupOpen } from "../emailPassword";
import { readTicket } from "../registrationTicket";
import { methodOfTicket, type SignupMethod } from "./entries";
import { TicketInvalidError } from "./errors";
import { resolveSignupTarget } from "./bound";

export type SignupFormView = {
  email: string | null;
  entry: string;
  method: SignupMethod;
  /** 外部の提供元で来た時の名前と表示名 */
  provider: { name: string; label: string } | null;
  initialName: string;
  rejoin: boolean;
  needsPassword: boolean;
  /** 同意を取る文書・版・題名(題名は表示だけ) */
  consents: Array<{ document: string; version: string; title: string }>;
  destination: string | null;
};

export async function readSignupFormView(
  token: string | null,
  options: { providers: readonly { name: string; issuer: string; label: string }[] },
): Promise<SignupFormView> {
  const ticket = await readTicket(token);
  if (!ticket) throw new TicketInvalidError();
  if (!ticket.identity && !emailSignupOpen()) throw new EmailPasswordClosedError();
  const target = await resolveSignupTarget({ email: ticket.email, identity: ticket.identity, providers: options.providers, ticketOpenedAt: ticket.createdAt });
  const method = methodOfTicket(ticket, options.providers);
  const providerItem = ticket.identity ? options.providers.find((item) => item.issuer === ticket.identity?.issuer) ?? null : null;
  const receivedName = typeof ticket.identity?.received?.name === "string" ? ticket.identity.received.name : "";
  const rejoin = target.kind === "return" && target.status === "withdrawn";
  return {
    email: ticket.email,
    entry: ticket.entry,
    method,
    provider: providerItem ? { name: providerItem.name, label: providerItem.label } : null,
    initialName: receivedName,
    rejoin,
    needsPassword: !ticket.identity,
    consents: currentConsentVersions(),
    destination: ticket.destination,
  };
}
