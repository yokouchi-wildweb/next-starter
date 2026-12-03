// src/domains/core/auth/services/server/account/index.ts
// アカウントの口(auth.account)の本物の束。メールアドレスの変更・登録 = ./emailChange.ts
// 本物: 利用者の読み書き = user の userService・listActiveByNormalizedEmail、リンク = ../verificationLinks、知らせ = auth.emailChanged(messaging)

import { messagingService } from "@/domains/core/messaging/services/server";
import { listActiveByNormalizedEmail } from "@/domains/core/user/services/server/finders/listActiveByNormalizedEmail";
import { userService } from "@/domains/core/user/services/server/userService";

import { message as emailChangedMessage } from "../../../plugs/messages/emailChanged";
import { consumeLink, issueLink } from "../verificationLinks";
import { createEmailChange } from "./emailChange";

export const { requestEmailChange, confirmEmailChange } = createEmailChange({
  currentEmailOf: async (userId) => {
    const user = await userService.get(userId);
    return user ? (user.email ?? null) : undefined;
  },
  holdersOf: async (email) => (await listActiveByNormalizedEmail(email)).map((user) => user.id),
  issueLink: (input) => issueLink(input),
  consumeLink: (token, kind) => consumeLink(token, kind),
  writeEmail: async (userId, email) => {
    await userService.update(userId, { email });
  },
  notifyChanged: (oldEmail, ip) => {
    messagingService
      .sendMessage(emailChangedMessage, {
        recipient: { channel: "email", address: oldEmail },
        vars: { occurredAt: new Date().toLocaleString("ja-JP"), ip: ip ?? "" },
      })
      .catch((error: unknown) => console.warn("[emailChange] failed to send the old-address notice", error));
  },
});

export { EMAIL_CHANGE_DEFAULT_DESTINATION, EMAIL_TAKEN_MESSAGE, EmailTakenError } from "./emailChange";
