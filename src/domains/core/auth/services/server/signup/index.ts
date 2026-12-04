// src/domains/core/auth/services/server/signup/index.ts
// 登録の流れの入口(auth.signupFlow): どの入口(メールのリンク・外部の提供元の登録の入口・事前登録・招待)も
// 登録の券 → 本登録フォーム(readSignupFormView)→ 送信(submitSignup)の 1 つの流れ。退会者の判断は 1 か所(assertWithdrawnMayReturn)
export { resolveSignupTarget } from "./bound";
export { methodOfTicket, sessionMethodOf, TICKET_ENTRIES, type SignupMethod, type TicketEntry } from "./entries";
export { AlreadyRegisteredError, TicketInvalidError } from "./errors";
export { submitSignup, type SignupAcquisitionInput, type SubmitSignupInput, type SubmitSignupResult } from "./submit";
export type { SignupTarget } from "./target";
export { readSignupFormView, type SignupFormView } from "./view";
export { signupConsentSlots, type SignupConsentSlot } from "./consentSlots";
export {
  ACCOUNT_UNAVAILABLE_CODE,
  AccountUnavailableError,
  assertWithdrawnMayReturn,
  EMAIL_UNAVAILABLE_CODE,
  EmailUnavailableError,
  WITHDRAWN_REFUSED_CODE,
  WithdrawnRefusedError,
} from "./withdrawn";
