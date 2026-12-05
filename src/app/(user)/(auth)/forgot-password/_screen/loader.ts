// src/app/(user)/(auth)/forgot-password/_screen/loader.ts
// /forgot-password の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 root(src/app/guard.ts)の createLoader(access public。未ログインで使う再設定の流れ)。URL の解釈だけ:
// searchParams.returnTo をサイト内のパスに限って(open redirect 対策、外は捨てる)再設定の後の行き先にする(ログインの画面の道が運ぶ。リンクの値に載る)。
// 設定 userEmailPassword が false(一般の利用者のメール + パスワードを止める、D141)なら notFound(管理者はこの画面を使わない)。
// サーバー側の取得は無い(送信はセクションコンテナ ForgotPassword が hook で行う)

import "server-only";

import { notFound } from "next/navigation";

import { authConfig } from "@/domains/core/auth/config";
import type { ScreenProps } from "@/lib/screens";
import { sanitizeRedirectPath } from "@/lib/url";
import { createLoader } from "@/app/guard";

export type ForgotPasswordScreenSearchParams = {
  /** 再設定の後の行き先(未解釈) */
  returnTo?: string | string[];
};

export type ForgotPasswordScreenData = {
  /** 検めた行き先。無い・外なら null(再設定の既定) */
  destination: string | null;
};

export const loadForgotPasswordScreen = createLoader({
  access: "public",
  key: async (props: ScreenProps<Record<string, never>, ForgotPasswordScreenSearchParams>): Promise<[string | undefined]> => {
    const { returnTo } = await props.searchParams;
    return [typeof returnTo === "string" ? returnTo : undefined];
  },
  load: async (_ctx, rawReturnTo): Promise<ForgotPasswordScreenData> => {
    if (!authConfig.userEmailPassword) {
      notFound();
    }
    return { destination: rawReturnTo ? sanitizeRedirectPath(rawReturnTo, "") || null : null };
  },
});
