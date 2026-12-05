// src/domains/core/auth/services/server/account/index.ts
// アカウントの口(auth.account)の本物の束。メールアドレスの変更・登録 = ./emailChange.ts、本人のパスワード = ./password.ts(保存先 ./attachPassword.ts)、
// つないでいるアカウント = ./connections.ts、ログインしてつなぐ = ./claimTicket.ts
// 本物: 利用者の読み書き = user の userService・listByNormalizedEmail、リンク = ../verificationLinks、知らせ = messaging(auth.emailChanged・
// auth.loginAdded・auth.passwordChanged)、パスワードを持つ人 = ../reset の holderOfUser、提供元の読み手は呼び手(route)が渡す

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { messagingService } from "@/domains/core/messaging/services/server";
import { listByNormalizedEmail } from "@/domains/core/user/services/server/finders/listByNormalizedEmail";
import { userService } from "@/domains/core/user/services/server/userService";
import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";

import { authConfig } from "../../../config";
import { message as emailChangedMessage } from "../../../plugs/messages/emailChanged";
import { message as loginAddedMessage } from "../../../plugs/messages/loginAdded";
import { message as passwordChangedMessage } from "../../../plugs/messages/passwordChanged";
import { getAuthOperations } from "../authPort";
import { removeConnectionUse } from "../connections/removeUse";
import { findIdentityOfUser, listGrantsOfUser, listIdentitiesOfUser, listInfosOfUser, loginIdentityIdsOfUser } from "../connections/store";
import { emailPasswordOpenForUser } from "../emailPassword";
import { bindVerifiedIdentity } from "../identity";
import { holderOfUser } from "../reset";
import { establishSession } from "../session/establishSession";
import { securityNoticeContact } from "../securityNoticeContact";
import { setAccountPassword } from "../setAccountPassword";
import { consumeLink, issueLink } from "../verificationLinks";
import { verifyCurrentUserPassword } from "../verifyCurrentUserPassword";
import { attachPassword } from "./attachPassword";
import { CONNECTION_NAME_INFO, createAccountConnections } from "./connections";
import { createEmailChange } from "./emailChange";
import { createOwnPassword } from "./password";

export const { requestEmailChange, confirmEmailChange } = createEmailChange({
  currentEmailOf: async (userId) => {
    const user = await userService.get(userId);
    return user ? (user.email ?? null) : undefined;
  },
  // 論理削除の行も持ち主(users_email_uq が数える行の全部。送る時に 409、使う時の一意のぶつかりにしない)
  holdersOf: async (email) => (await listByNormalizedEmail(email)).map((user) => user.id),
  issueLink: (input) => issueLink(input),
  consumeLink: (token, kind) => consumeLink(token, kind),
  writeEmail: async (userId, email) => {
    await userService.update(userId, { email });
  },
  notifyChanged: (oldEmail) => {
    messagingService
      .sendMessage(emailChangedMessage, {
        recipient: { channel: "email", address: oldEmail },
        vars: { occurredAt: new Date().toLocaleString("ja-JP"), contactEmail: securityNoticeContact() },
      })
      .catch((error: unknown) => console.warn("[emailChange] failed to send the old-address notice", error));
  },
});

/** 送りっぱなしの連絡(失敗は記録だけ) */
function sendQuietly(label: string, send: () => Promise<unknown>): void {
  send().catch((error: unknown) => console.warn(`[account] failed to send ${label}`, error));
}

export const { setOwnPassword, changeOwnPassword } = createOwnPassword<ResponseCookies>({
  holderOfUser: (userId) => holderOfUser(userId),
  passwordOpenFor: emailPasswordOpenForUser,
  emailOf: async (userId) => {
    const user = await userService.get(userId);
    return user ? (user.email ?? null) : undefined;
  },
  attachPassword,
  verifyLocalPassword: (userId, password) => verifyCurrentUserPassword(userId, password),
  verifyIdToken: async (token) => {
    try {
      const verified = await getAuthOperations().verifyCredential({ kind: "idToken", token });
      return { accountId: verified.accountId, issuer: verified.issuer, authTime: verified.authTime };
    } catch {
      return null;
    }
  },
  setPassword: setAccountPassword,
  reissueSession: async ({ holder, email, cookies, ip }) => {
    // 失効の境目(今)と同じ秒の認証は通る(invalidationBoundary)。停止中などの判断は 1 関数と establishSession
    const bound = await bindVerifiedIdentity({
      accountId: holder.identity.subject,
      issuer: holder.identity.issuer,
      email,
      phoneNumber: null,
      authTime: Math.floor(Date.now() / 1000),
      method: "pwd",
    });
    if (bound) await establishSession({ cookies, identity: bound, ip });
  },
  notifyLoginAdded: (userId) =>
    sendQuietly("the login-added notice", async () => {
      const user = await userService.get(userId);
      if (!user?.email) return;
      await messagingService.sendMessage(loginAddedMessage, {
        recipient: { userId },
        vars: { provider: "メールアドレスとパスワード", occurredAt: new Date().toLocaleString("ja-JP"), contactEmail: securityNoticeContact() },
      });
    }),
  notifyPasswordChanged: (userId) =>
    sendQuietly("the password-changed notice", () =>
      messagingService.sendMessage(passwordChangedMessage, {
        recipient: { userId },
        vars: { occurredAt: new Date().toLocaleString("ja-JP"), contactEmail: securityNoticeContact() },
      }),
    ),
});

/** つないでいるアカウントの口(提供元の読み手は呼び手が @/wiring/authBackend から渡す) */
export function accountConnectionsOf(providers: ConnectionProviderRegistry) {
  return createAccountConnections({
    listIdentities: (userId) => listIdentitiesOfUser(userId),
    listGrants: (userId) => listGrantsOfUser(userId),
    listNames: (userId) => listInfosOfUser(userId, CONNECTION_NAME_INFO),
    loginIdentityIds: (userId) => loginIdentityIdsOfUser(userId),
    showNames: () => authConfig.connectionsDisplay.showNames,
    findProviderByIssuer: (issuer) => providers.findByIssuer(issuer),
    findProvider: (name) => providers.find(name),
    findIdentityOfUser: (userId, issuer) => findIdentityOfUser(userId, issuer),
    removeUse: ({ userId, identityId, use }) => removeConnectionUse({ userId, identityId, use, reason: "user", providers }),
  });
}

export { claimTicketIdentity } from "./claimTicket";
export type { AccountConnection, AccountConnectionUse } from "./connections";
export { EMAIL_CHANGE_DEFAULT_DESTINATION, EMAIL_TAKEN_MESSAGE, EmailTakenError } from "./emailChange";
