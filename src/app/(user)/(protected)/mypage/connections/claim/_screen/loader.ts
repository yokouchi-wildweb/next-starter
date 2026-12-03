// src/app/(user)/(protected)/mypage/connections/claim/_screen/loader.ts
// /mypage/connections/claim(『そのアカウントでログインしてつなぐ』、D91 (c))の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 (user)/(protected) の createLoader(access authenticated。未ログインは /login)。URL の解釈だけ:
// searchParams.next をサイト内のパスに限って(open redirect 対策、外は "/")つないだ後の行き先にする。
// 来る道: /login?login_error=already_registered の loader がログインの後の行き先をここへ向ける(券の Cookie は外部ログインの戻りが置いた)

import "server-only";

import type { ScreenProps } from "@/lib/screens";
import { sanitizeRedirectPath } from "@/lib/url";
import { createLoader } from "@/app/(user)/(protected)/guard";

/** next が無い・外の時の行き先 */
const DEFAULT_NEXT = "/";

export type MyPageConnectionClaimScreenSearchParams = {
  /** つないだ後の行き先(未解釈) */
  next?: string | string[];
};

export type MyPageConnectionClaimScreenData = {
  next: string;
};

export const loadMyPageConnectionClaimScreen = createLoader({
  access: "authenticated",
  key: async (props: ScreenProps<Record<string, never>, MyPageConnectionClaimScreenSearchParams>): Promise<[string | undefined]> => {
    const { next } = await props.searchParams;
    return [typeof next === "string" ? next : undefined];
  },
  load: async (_ctx, rawNext): Promise<MyPageConnectionClaimScreenData> => {
    return { next: sanitizeRedirectPath(rawNext, DEFAULT_NEXT) };
  },
});
