// src/domains/core/auth/entities/authRegistrationTicket/model.ts

import type { AuthRegistrationTicketTable } from "./drizzle";

/** 登録の券の行 */
export type AuthRegistrationTicketRow = typeof AuthRegistrationTicketTable.$inferSelect;
