// src/app/(user)/(auth)/auth/continue/_screen/loader.ts
// /auth/continue(確かめのリンクの着地、auth.verificationLinks D65)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 root(src/app/guard.ts)の createLoader(access public)。URL の解釈だけで、リンクは使わない(GET では使わない、使うのは『続ける』の POST)。
// - k = reset(パスワードの再設定): /password/reset?t=<値> へ移す(再設定の画面が『続ける』と新しいパスワードを持つ)
// - k = email_change(メールの変更・登録): 種類 email_change と値 t を渡す(『続ける』の POST 先は POST /api/auth/links/email-change)
// - k = signup か無し: 新規登録の『続ける』の画面へ値 t を渡す(無ければ null = 使えないリンク)
// 門番は付けない(再設定は新規登録が閉じていても使う。使い切る POST のルートは各自の門番)

import "server-only";

import { redirect } from "next/navigation";

import type { ScreenProps } from "@/lib/screens";
import { createLoader } from "@/app/guard";

export type AuthContinueScreenSearchParams = {
  /** リンクの値(未解釈) */
  t?: string | string[];
  /** リンクの種類 signup | reset | email_change(未解釈) */
  k?: string | string[];
};

export type AuthContinueScreenData = {
  /** リンクの種類(signup = 新規登録・email_change = メールの変更・登録)。分からない値は signup */
  kind: "signup" | "email_change";
  /** リンクの値。URL に無ければ null */
  token: string | null;
};

const RESET_PATH = "/password/reset";

export const loadAuthContinueScreen = createLoader({
  access: "public",
  key: async (props: ScreenProps<Record<string, never>, AuthContinueScreenSearchParams>): Promise<[string | null, string | null]> => {
    const { t, k } = await props.searchParams;
    return [typeof t === "string" && t !== "" ? t : null, typeof k === "string" ? k : null];
  },
  load: async (_ctx, token, kind): Promise<AuthContinueScreenData> => {
    if (kind === "reset") {
      redirect(token ? `${RESET_PATH}?${new URLSearchParams({ t: token }).toString()}` : RESET_PATH);
    }
    return { kind: kind === "email_change" ? "email_change" : "signup", token };
  },
});
