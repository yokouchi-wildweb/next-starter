// src/app/(user)/(auth)/signup/_screen/loader.ts
// /signup の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 root(src/app/guard.ts)の createLoader(public。未ログインで使う登録の流れ)。
// searchParams.returnTo をサイト内のパスに限って(open redirect 対策、外は捨てる)登録の後の行き先にする(メールのリンクと外部の入口が運ぶ)。
// 外部のログインの入口を listLoginEntries(項目の読み手は @/wiring/authBackend)で作って返す。

import "server-only";

import { listLoginEntries, type LoginEntry } from "@/domains/core/auth/services/server/loginEntries";
import { sanitizeRedirectPath } from "@/lib/url";
import { connectionProviderRegistry } from "@/wiring/authBackend";
import type { ScreenProps } from "@/lib/screens";
import { createLoader } from "@/app/guard";

export type SignupScreenSearchParams = {
  /** 登録の後に移る内部パス(未解釈) */
  returnTo?: string | string[];
};

export type SignupScreenData = {
  /** 登録の後の行き先(サイト内のパスに限った物、無ければ null = ようこその既定) */
  destination: string | null;
  /** 外部のログインの入口(設定 loginEntries の順、出せない物は除いた) */
  loginEntries: LoginEntry[];
};

export const loadSignupScreen = createLoader({
  access: "public",
  key: async (props: ScreenProps<Record<string, never>, SignupScreenSearchParams>): Promise<[string | undefined]> => {
    const { returnTo } = await props.searchParams;
    return [typeof returnTo === "string" ? returnTo : undefined];
  },
  load: async (_ctx, rawReturnTo): Promise<SignupScreenData> => {
    const destination = rawReturnTo ? sanitizeRedirectPath(rawReturnTo, "") || null : null;
    return {
      destination,
      loginEntries: listLoginEntries(connectionProviderRegistry, destination ? { redirectTo: destination } : {}),
    };
  },
});
