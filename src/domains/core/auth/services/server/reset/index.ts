// src/domains/core/auth/services/server/reset/index.ts
// パスワードの再設定とパスワードを持つ人の入口(auth.reset、D79 D80 D82)。本物の束: user の正規化したメールで引く口・身元と資格の表・
// 選んだ実装のメールのアカウント(提供元を読む)・確かめのリンク・setAccountPassword・1 関数とセッション・連絡 auth.passwordChanged

import { messagingService } from "@/domains/core/messaging/services/server";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { listActiveByNormalizedEmail } from "@/domains/core/user/services/server/finders/listActiveByNormalizedEmail";
import { USER_REGISTERED_STATUSES } from "@/domains/core/user/constants";

import { message as passwordChangedMessage } from "../../../plugs/messages/passwordChanged";
import { emailPasswordOpenForUser } from "../emailPassword";
import { bindVerifiedIdentity } from "../identity";
import { formerAccountOf } from "../identity/formerAccount";
import { passwordAccountOf } from "../identity/passwordAccount";
import { localCredentialOf } from "../identity/identityReads";
import { noticeTime } from "../lockout/notice";
import { establishSession } from "../session/establishSession";
import { securityNoticeContact } from "../securityNoticeContact";
import { setAccountPassword } from "../setAccountPassword";
import { recordSignupFailure } from "../signupAudit";
import { consumeLink, issueLink } from "../verificationLinks";
import { createPasswordHolders } from "./holder";
import { createPasswordReset } from "./reset";

export const { holderOfUser, passwordHolderOf } = createPasswordHolders({
  listUsers: (normalizedEmail, tx) => listActiveByNormalizedEmail(normalizedEmail, tx),
  isRegistered: (status) => (USER_REGISTERED_STATUSES as readonly string[]).includes(status),
  localCredentialOf: (userId, tx) => localCredentialOf(userId, tx),
  passwordAccountOf: (userId) => passwordAccountOf(userId),
  formerAccountOf: (userId, tx) => formerAccountOf(userId, tx),
});

export const { requestPasswordReset, completePasswordReset, accountStatusOf } = createPasswordReset({
  passwordHolderOf: (email) => passwordHolderOf(email),
  holderOfUser: (userId) => holderOfUser(userId),
  passwordOpenFor: emailPasswordOpenForUser,
  issueLink: (input) => issueLink(input),
  consumeLink: (token, kind) => consumeLink(token, kind),
  setPassword: setAccountPassword,
  bindVerifiedIdentity,
  establishSession,
  notifyChanged: (userId) => {
    messagingService
      .sendMessage(passwordChangedMessage, {
        recipient: { userId },
        vars: { occurredAt: noticeTime(new Date()), contactEmail: securityNoticeContact() },
      })
      .catch((error: unknown) => console.warn("[reset] failed to send the password-changed notice", error));
  },
  recordFailure: (reason, email) => recordSignupFailure({ flow: "password_reset", reason, email }),
});

export { AccountNotFoundError, type CompletePasswordResetResult } from "./reset";
export type { PasswordHolder } from "./holder";
