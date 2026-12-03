// src/domains/core/userXProfile/services/server/userXProfileService.ts
// X の API の用途の入口(server)。本物の束: auth の公開の口(useKey・identityFor・findByIdentity・readInfos)と lib x の項目・クライアント。
// 表のサービスは持たない(user_x_profiles は 02-10 で消えるまで宣言だけ、registered false)。中身: ./xAccount.ts

import { readInfos, useKey } from "@/domains/core/auth/services/server/connectionReads";
import { findByIdentity, identityFor } from "@/domains/core/auth/services/server/identity";
import { createXOAuth2UserClient, X_ISSUER, xConnectionProvider } from "@/lib/x";

import { createXAccountService, X_API_USE } from "./xAccount";

export const userXProfileService = createXAccountService({
  useKey: (userId) => useKey({ userId, provider: xConnectionProvider, use: X_API_USE }),
  subjectOf: async (userId) => (await identityFor(userId, X_ISSUER))?.subject ?? null,
  userIdOf: async (xUserId) => (await findByIdentity({ issuer: X_ISSUER, subject: xUserId }))?.id ?? null,
  infosOf: (userIds) => readInfos(userIds, xConnectionProvider),
  createClient: createXOAuth2UserClient,
});

export { X_API_USE, X_NOT_CONNECTED_MESSAGE, type XAccount } from "./xAccount";
