// src/domains/core/auth/services/server/registrationTicket/index.ts
// 登録の券の入口(auth.registrationTicket): openTicket / readTicket / closeTicket・新規登録のリンクから開く openTicketFromSignupLink・Cookie の口

export { closeTicket, openTicket, readTicket } from "./bound";
export { openTicketFromSignupLink } from "./fromSignupLink";
export { clearTicketCookie, REG_TICKET_COOKIE, setTicketCookie, ticketTokenOf, type TicketCookieReader } from "./cookie";
export type { RegistrationTicket, RegistrationTicketContent, RegistrationTicketMarks } from "./ticket";
