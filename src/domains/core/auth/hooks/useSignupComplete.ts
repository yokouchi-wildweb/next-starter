// src/domains/core/auth/hooks/useSignupComplete.ts
// ようこそ(本登録の完了、/signup/complete、D41 D42)の処理を持つ公開 hook。遷移の守り(/signup/register からの遷移だけを通す、
// 失敗はエラー画面)と、正当な遷移でのサインアップ完了コンバージョン(mount あたり 1 回。env 未設定なら no-op)と、
// 『はじめる』の行き先(URL の ?next= をサイト内のパスに限った物、無ければ設定 signup.welcomeDestination)。
// 画面は hook を呼んで isChecking の間は読み込み中、それ以外はようこその見た目を描くだけ
// (契約: src/domains/core/auth/README.md 公開 hook の契約表)

"use client";

import { useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";

import { authConfig } from "@/domains/core/auth/config";
import { useGoogleAdsConversion } from "@/lib/googleTag";
import { useTransitionGuard } from "@/lib/transitionGuard";
import { sanitizeRedirectPath } from "@/lib/url";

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
  const destination = useMemo(() => sanitizeRedirectPath(next, authConfig.signup.welcomeDestination), [next]);

  return { isChecking, isValidTransition, destination } as const;
}
