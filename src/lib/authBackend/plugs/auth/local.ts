// src/lib/authBackend/plugs/auth/local.ts
// 認証の口(選ぶ点 auth)の実装 local: 字面の宣言 declaration と本体 adapter。資格は呼び手の store(bind で渡す)

import type { BackendDeclaration } from "@/lib/backends";

import type { AuthAdapter } from "../../points";
import { createLocalAuthOperations } from "../../local/operations";

export const declaration = {
  provides: [
    "auth.createAccount",
    "auth.updateAccount",
    "auth.deleteAccount",
    "auth.getAccount",
    "auth.findAccountByEmail",
    "auth.verifyCredential",
    "auth.revokeSessions",
  ],
  requires: [],
  billing: [{ kind: "none" }],
  env: { required: [] },
} as const satisfies BackendDeclaration;

export const adapter: AuthAdapter = {
  isConfigured: () => ({ configured: true }),
  bind: createLocalAuthOperations,
};
