// src/domains/core/auth/services/server/signup/consentSlots.ts
// 本登録フォームの同意の差し込み(増設点 signupConsents、D110)の 1 つの判断: 門番で開いたドメインの項目のうち、今記録する項目(isActive)だけ。
// 欄(signupConsentSlots)と送信(./submit.ts の runSignupConsents)が同じ並びを読む → 欄の出ない項目は呼ばれず、チェックしたのに何も残らない事が無い。
// 欄を出すのは表示の文(label)を持つ項目だけ。label = 項目が記録する文と同じ(messaging の宣伝の同意 = 設定 promotionConsent.label、D234)。
// 欄の読み手は /signup/register の loader

import { gate } from "@/featureGate";

import { signupConsents } from "../../../extensions/signupConsents";
import type { SignupConsentItem } from "../../../types/signupConsent";

export type SignupConsentSlot = { name: string; label: string };

/** 今記録する項目(並び = 一覧の順)。閉じたドメインの項目と isActive() が false の項目を外す */
export function activeSignupConsents(): SignupConsentItem[] {
  return gate
    .plugs(signupConsents)
    .map(({ plug }) => plug)
    .filter((item) => item.isActive?.() ?? true);
}

/** 今記録する項目の欄(並び = 一覧の順)。label を持たない項目は欄を出さない(値を送る画面を fork が作る) */
export function signupConsentSlots(): SignupConsentSlot[] {
  return activeSignupConsents()
    .filter((item): item is SignupConsentItem & { label: string } => typeof item.label === "string" && item.label.length > 0)
    .map((item) => ({ name: item.name, label: item.label }));
}
