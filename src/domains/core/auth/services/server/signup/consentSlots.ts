// src/domains/core/auth/services/server/signup/consentSlots.ts
// 本登録フォームに出す同意の差し込みの欄(増設点 signupConsents、D110): 門番で開いた項目のうち、表示の文(label)を持つ物だけ。
// label = 項目が記録する文と同じ(messaging の宣伝の同意 = 設定 promotionConsent.label、D234)。読み手は /signup/register の loader

import { gate } from "@/featureGate";

import { signupConsents } from "../../../extensions/signupConsents";

export type SignupConsentSlot = { name: string; label: string };

/** 開いた項目の欄(並び = 一覧の順)。label を持たない項目は欄を出さない(値を送る画面を fork が作る) */
export function signupConsentSlots(): SignupConsentSlot[] {
  return gate
    .plugs(signupConsents)
    .map(({ plug }) => plug)
    .filter((item): item is typeof item & { label: string } => typeof item.label === "string" && item.label.length > 0)
    .map((item) => ({ name: item.name, label: item.label }));
}
