// src/lib/authBackend/plugs/auth/firebase.ts
// 認証の口(選ぶ点 auth)の実装 firebase: 字面の宣言 declaration と本体 adapter(Admin SDK の Auth、@/lib/firebase/server)

import type { BackendDeclaration } from "@/lib/backends";
import { getServerAuth, isFirebaseServerConfigured } from "@/lib/firebase/server";

import type { AuthAdapter } from "../../points";
import { createFirebaseAuthOperations } from "../../firebase/operations";

export const declaration = {
  provides: [
    "auth.createAccount",
    "auth.updateAccount",
    "auth.deleteAccount",
    "auth.getAccount",
    "auth.findAccountByEmail",
    "auth.verifyCredential",
    "auth.revokeSessions",
    "auth.createEmailLink",
  ],
  requires: [],
  billing: [{ kind: "mau" }],
  env: { required: ["MY_SERVICE_ACCOUNT_KEY"] },
} as const satisfies BackendDeclaration;

const operations = createFirebaseAuthOperations(getServerAuth);

export const adapter: AuthAdapter = {
  // 鍵の有無だけを見る(SDK を初期化しない)
  isConfigured: () =>
    isFirebaseServerConfigured() ? { configured: true } : { configured: false, missing: ["MY_SERVICE_ACCOUNT_KEY"] },
  // 自社の資格は Firebase が持つので store は読まない
  bind: () => operations,
};
