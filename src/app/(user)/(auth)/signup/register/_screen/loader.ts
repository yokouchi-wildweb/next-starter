// src/app/(user)/(auth)/signup/register/_screen/loader.ts
// /signup/register(本登録フォーム)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 root(src/app/guard.ts)の createLoader(access public)。登録の券(Cookie)を読むのはフォームの hook(GET /api/auth/signup/ticket)。
// ここは開いている同意の差し込みの欄(増設点 signupConsents の項目のうち label を持つ物、signupConsentSlots)を返すだけ。

import "server-only";

import { signupConsentSlots, type SignupConsentSlot } from "@/domains/core/auth/services/server/signup";
import { createLoader } from "@/app/guard";

export type SignupRegisterScreenData = {
  /** 本登録フォームに出す同意の差し込みの欄(名前と文、並び = 項目の一覧の順) */
  consentSlots: SignupConsentSlot[];
};

export const loadSignupRegisterScreen = createLoader({
  access: "public",
  load: async (): Promise<SignupRegisterScreenData> => ({ consentSlots: signupConsentSlots() }),
});
