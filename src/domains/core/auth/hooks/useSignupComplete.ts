// src/domains/core/auth/hooks/useSignupComplete.ts
// ようこそ(本登録の完了、/signup/complete、D41 D42)の処理を持つ公開 hook。遷移の守り(/signup/register からの遷移だけを通す、
// 失敗はエラー画面)と、正当な遷移でのサインアップ完了コンバージョン(mount あたり 1 回。env 未設定なら no-op)と、
// 『はじめる』の行き先(URL の ?next= をサイト内のパスに限った物、無ければ入口ごとの設定 signup.welcomeDestination / entryWelcomeDestination)と、
// 入口(URL の ?entry=entry = /entry の事前登録、ほか = signup。文言と既定の行き先だけを分ける、D91 (e))。
// ようこその URL の形は signupWelcomeHref がここで持つ(本登録フォームの hook が呼ぶ)。
// 画面は hook を呼んで isChecking の間は読み込み中、それ以外はようこその見た目を描くだけ
// (契約: src/domains/core/auth/README.md 公開 hook の契約表)

"use client";

import { useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";

import { authConfig } from "@/domains/core/auth/config";
import { useGoogleAdsConversion } from "@/lib/googleTag";
import { useTransitionGuard } from "@/lib/transitionGuard";
import { sanitizeRedirectPath } from "@/lib/url";

/** ようこその入口(/entry の事前登録 = "entry"、ほか = "signup") */
export type SignupWelcomeEntry = "signup" | "entry";

const WELCOME_PATH = "/signup/complete";
const ENTRY_PARAM = "entry";

const welcomeDestinationOf = (entry: SignupWelcomeEntry) =>
  entry === "entry" ? authConfig.signup.entryWelcomeDestination : authConfig.signup.welcomeDestination;

/** ようこその URL(行き先が無ければ入口ごとの設定の既定。入口 entry の時だけ ?entry=entry を運ぶ) */
export function signupWelcomeHref({ destination, entry }: { destination: string | null; entry: string }): string {
  const welcomeEntry: SignupWelcomeEntry = entry === "entry" ? "entry" : "signup";
  const params = new URLSearchParams({ next: destination || welcomeDestinationOf(welcomeEntry) });
  if (welcomeEntry === "entry") params.set(ENTRY_PARAM, "entry");
  return `${WELCOME_PATH}?${params.toString()}`;
}

export function useSignupComplete() {
  const { isChecking, isValidTransition } = useTransitionGuard({
    allowedReferers: ["/signup/register"],
    onFail: { action: "error" },
  });

  // fire は mount あたり 1 回の守りを内包する(useGoogleAdsConversion)
  const { fire } = useGoogleAdsConversion();
  useEffect(() => {
    if (isValidTransition) fire("signup");
  }, [isValidTransition, fire]);

  const searchParams = useSearchParams();
  const next = searchParams?.get("next") ?? null;
  const entry: SignupWelcomeEntry = searchParams?.get(ENTRY_PARAM) === "entry" ? "entry" : "signup";
  const destination = useMemo(() => sanitizeRedirectPath(next, welcomeDestinationOf(entry)), [next, entry]);

  return { isChecking, isValidTransition, destination, entry } as const;
}
