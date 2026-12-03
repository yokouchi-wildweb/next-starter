// src/domains/core/auth/services/server/registrationTicket/bound.ts
// 登録の券の本物の束: 表 = drizzle、寿命 = authConfig.registrationTicket.ttlMinutes(入口は ./index.ts)

import { generateSecretToken, hashSecretToken } from "@/lib/crypto";

import { authConfig } from "../../../config";
import { drizzleRegistrationTicketStore } from "./store";
import { createRegistrationTickets } from "./ticket";

export const { openTicket, readTicket, closeTicket } = createRegistrationTickets({
  store: drizzleRegistrationTicketStore,
  ttlMinutes: () => authConfig.registrationTicket.ttlMinutes,
  newToken: () => generateSecretToken(),
  hashToken: hashSecretToken,
});
