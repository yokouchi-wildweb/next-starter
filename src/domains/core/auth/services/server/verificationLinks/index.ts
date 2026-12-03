// src/domains/core/auth/services/server/verificationLinks/index.ts
// 確かめのリンクの入口(auth.verificationLinks)。本物の束: 表 = drizzle、回数 = rateLimit の consumeRateLimit(scope auth.linkEmail)、
// メール = auth の連絡(plugs/messages)を sendMailMessage で。新規登録は入口 entry の時 auth.earlyRegistration、ほかは auth.verification、
// 再設定は auth.passwordReset、メールの変更・登録(email_change)は auth.emailChange(新しいアドレスへ)

import { business } from "@/business";
import { consumeRateLimit } from "@/domains/core/rateLimit/services/server";
import { generateSecretToken, hashSecretToken } from "@/lib/crypto";
import { db } from "@/lib/drizzle";
import { getAppBaseUrl } from "@/lib/url";

import { authConfig } from "../../../config";
import { message as earlyRegistrationMessage } from "../../../plugs/messages/earlyRegistration";
import { message as emailChangeMessage } from "../../../plugs/messages/emailChange";
import { message as passwordResetMessage } from "../../../plugs/messages/passwordReset";
import { message as verificationMessage } from "../../../plugs/messages/verification";
import { sendMailMessage } from "../sendMailMessage";
import { createVerificationLinks } from "./links";
import { drizzleVerificationLinkStore } from "./store";
import type { SignupLinkContext, VerificationLinkKind } from "./types";

/** 宛先ごとの回数の鍵の scope */
export const LINK_EMAIL_RATE_SCOPE = "auth.linkEmail";

async function sendLinkMail(input: { kind: VerificationLinkKind; email: string; url: string; context: unknown }): Promise<void> {
  switch (input.kind) {
    case "signup": {
      const context = input.context as SignupLinkContext;
      if (context.entry === "entry") {
        await sendMailMessage(earlyRegistrationMessage, input.email, {
          email: input.email,
          verificationUrl: input.url,
          serviceNameShort: business.serviceNameShort,
        });
        return;
      }
      await sendMailMessage(verificationMessage, input.email, { email: input.email, verificationUrl: input.url });
      return;
    }
    case "reset":
      await sendMailMessage(passwordResetMessage, input.email, { resetUrl: input.url });
      return;
    case "email_change":
      await sendMailMessage(emailChangeMessage, input.email, { newEmail: input.email, verificationUrl: input.url });
      return;
  }
}

export const { issueLink, consumeLink } = createVerificationLinks({
  store: drizzleVerificationLinkStore,
  config: () => authConfig.links,
  countEmail: async (kind, email, rule) => {
    const result = await consumeRateLimit({
      key: { scope: LINK_EMAIL_RATE_SCOPE, identifier: `${kind}:${email}` },
      rule: { window: "fixed", windowSeconds: rule.windowSeconds, limit: rule.limit },
    });
    return result.allowed;
  },
  send: sendLinkMail,
  baseUrl: getAppBaseUrl,
  newToken: () => generateSecretToken(),
  hashToken: hashSecretToken,
  transaction: (fn) => db.transaction((tx) => fn(tx)),
});

export {
  INVALID_LINK_CODE,
  INVALID_LINK_MESSAGE,
  LINK_EMAIL_LIMIT_MESSAGE,
  LinkResendTooSoonError,
  VERIFICATION_LINK_PATH,
} from "./links";
export {
  SIGNUP_ENTRIES,
  type ConsumedLink,
  type IssueLinkInput,
  type SignupEntry,
  type SignupLinkContext,
  type VerificationLinkKind,
} from "./types";
