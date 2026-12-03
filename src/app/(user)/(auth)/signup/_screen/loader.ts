// src/app/(user)/(auth)/signup/_screen/loader.ts
// /signup の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 root(src/app/guard.ts)の createLoader(public。未ログインで使う登録の流れ)。
// 外部のログインの入口を listLoginEntries(項目の読み手は @/wiring/authBackend)で作って返す(遷移先は載せない)。

import "server-only";

import { listLoginEntries, type LoginEntry } from "@/domains/core/auth/services/server/loginEntries";
import { connectionProviderRegistry } from "@/wiring/authBackend";
import { createLoader } from "@/app/guard";

export type SignupScreenData = {
  /** 外部のログインの入口(設定 loginEntries の順、出せない物は除いた) */
  loginEntries: LoginEntry[];
};

export const loadSignupScreen = createLoader({
  access: "public",
  load: async (): Promise<SignupScreenData> => ({ loginEntries: listLoginEntries(connectionProviderRegistry) }),
});
