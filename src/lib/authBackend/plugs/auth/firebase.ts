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
  ],
  requires: [],
  billing: [{ kind: "mau" }],
  env: { required: ["MY_SERVICE_ACCOUNT_KEY"], optional: ["NEXT_PUBLIC_FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"] },
  about: "移行中のフォーク用。新しくは選ばない",
  // 提供元の側の副作用(セッションの取り消し・無効化・物理削除の時のアカウントの削除)は送り箱が届ける(D58 (2)(5))
  requiresFeatures: ["outbox"],
} as const satisfies BackendDeclaration;

const operations = createFirebaseAuthOperations(getServerAuth);

export const adapter: AuthAdapter = {
  // 鍵の有無だけを見る(SDK を初期化しない)
  isConfigured: () =>
    isFirebaseServerConfigured() ? { configured: true } : { configured: false, missing: ["MY_SERVICE_ACCOUNT_KEY"] },
  // 自社の資格は Firebase が持つので store は読まない
  bind: () => operations,
};
