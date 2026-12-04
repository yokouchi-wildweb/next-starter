// src/domains/core/auth/services/server/signup/entries.ts
// 登録の券の入口(entry)と本人確認の方法(method、節目 created と画面に渡す)

import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";

import type { RegistrationTicket } from "../registrationTicket";

/**
 * 入口: signup = 新規登録の画面(メール・外部ログイン)/ entry = 事前登録 /entry(同じ流れの値違い D91 (e))/
 * login = 外部の提供元のログインがメールの本登録済みの人に当たった時(身元を残し、ログインの後に claim-ticket が結ぶ D91 (c))。
 * 退会者のログインは券を開かない(D124)
 */
export const TICKET_ENTRIES = ["signup", "entry", "login"] as const;
export type TicketEntry = (typeof TICKET_ENTRIES)[number];

/** 本人確認の方法の名前: email = 確かめのリンク / password = 自前のパスワード / 外部の提供元の項目の名前 */
export type SignupMethod = string;

/** 券の本人確認の方法(外部の身元は発行元から項目の名前、知らない発行元は字面) */
export function methodOfTicket(ticket: Pick<RegistrationTicket, "identity">, providers: readonly { name: string; issuer: string }[]): SignupMethod {
  if (!ticket.identity) return "email";
  if (ticket.identity.issuer === LOCAL_AUTH_ISSUER) return "password";
  return providers.find((item) => item.issuer === ticket.identity?.issuer)?.name ?? ticket.identity.issuer;
}

/** セッションの方法(運ぶ値 amr) */
export function sessionMethodOf(ticket: Pick<RegistrationTicket, "identity">): "link" | "pwd" | "oauth" {
  if (!ticket.identity) return "link";
  return ticket.identity.issuer === LOCAL_AUTH_ISSUER ? "pwd" : "oauth";
}
