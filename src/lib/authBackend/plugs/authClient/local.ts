// src/lib/authBackend/plugs/authClient/local.ts
// 認証の口の画面の側(選ぶ点 authClient)の実装 local: 字面の宣言 declaration と本体 adapter。
// ログイン・ログアウトは呼び手のアプリのセッションの操作(bind で渡す)

import type { BackendSideDeclaration } from "@/lib/backends";

import type { AuthClientAdapter } from "../../points";
import { createLocalAuthClientOperations } from "../../local/clientOperations";

export const declaration = {
  provides: ["auth.signInWithPassword", "auth.signOut", "auth.getIdToken"],
  requires: [],
  billing: [{ kind: "none" }],
  env: { required: [] },
} as const satisfies BackendSideDeclaration;

export const adapter: AuthClientAdapter = {
  isConfigured: () => ({ configured: true }),
  bind: createLocalAuthClientOperations,
};
