// src/app/api/auth/signup/ticket/route.ts
//
// 本登録フォームに出す値(auth の readSignupFormView)。登録の券は httpOnly の Cookie reg_ticket(『続ける』・提供元の戻り・退会者のパスワードのログインで置いた物)。
// 200 { email, entry, method, provider, initialName, rejoin, lostOnRejoin, needsPassword, consents, destination } /
// 400 ticket_invalid(券が無い・期限切れ)/ 409 already_registered(券の後に登録が済んだ)/ 403 withdrawn_refused。GET は何も書かない

import { readSignupFormView } from "@/domains/core/auth/services/server/signup";
import { ticketTokenOf } from "@/domains/core/auth/services/server/registrationTicket";
import { createApiRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

export const GET = createApiRoute(
  {
    operation: "GET /api/auth/signup/ticket",
    operationType: "read",
    access: "public",
    skipForDemo: true,
    rateLimit: "apiGeneral",
  },
  async (req) => readSignupFormView(ticketTokenOf(req.cookies), { providers: connectionProviderRegistry.list() }),
);
