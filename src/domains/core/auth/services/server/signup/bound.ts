// src/domains/core/auth/services/server/signup/bound.ts
// 登録の相手の判断の本物の束(身元の表・重複の確かめ・user の読み口)

import { findUserById } from "@/domains/core/user/services/server/finders/findUserById";

import { findAccountsByEmail } from "../duplicates";
import { findIdentityWithUser } from "../identity/findByIdentity";
import { createResolveSignupTarget } from "./target";

export const resolveSignupTarget = createResolveSignupTarget({
  findIdentityWithUser,
  findAccountsByEmail,
  nameOf: async (userId) => (await findUserById(userId))?.name ?? null,
});
