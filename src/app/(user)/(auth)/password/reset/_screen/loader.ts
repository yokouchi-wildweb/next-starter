// src/app/(user)/(auth)/password/reset/_screen/loader.ts
// /password/reset(パスワードの再設定のリンクの着地、/auth/continue の k=reset が移す)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 root(src/app/guard.ts)の createLoader(access public)。URL の解釈だけ: searchParams.t(リンクの値)を取り出して返す。無ければ null。
// リンクは GET では使わない(使い切るのはセクションコンテナ ResetPassword の『続ける』の POST、D65)。サーバー側の取得も redirect も無い。

import "server-only";

import type { ScreenProps } from "@/lib/screens";
import { createLoader } from "@/app/guard";

export type PasswordResetScreenSearchParams = {
  /** リンクの値(未解釈) */
  t?: string | string[];
};

export type PasswordResetScreenData = {
  /** リンクの値。URL に無ければ null(使えないリンク) */
  token: string | null;
};

export const loadPasswordResetScreen = createLoader({
  access: "public",
  key: async (props: ScreenProps<Record<string, never>, PasswordResetScreenSearchParams>): Promise<[string | null]> => {
    const { t } = await props.searchParams;
    return [typeof t === "string" && t !== "" ? t : null];
  },
  load: async (_ctx, token): Promise<PasswordResetScreenData> => {
    return { token };
  },
});
