// src/domains/core/auth/hooks/useSignupLinkContinue.ts
//
// 新規登録のリンクの着地(/auth/continue?t=…&k=signup)の公開 hook(auth.verificationLinks、D65)。
// リンクは開いただけでは使わない: 『続ける』を押した時だけ POST /api/auth/links/continue で使い切り、ルートが登録の券の Cookie を置く。
// 成功 = 本登録フォーム(応答の next、行き先は券が持つ)へ。失敗は同じ画面に出す:
// invalid(期限切れ・使用済み)/ registered(本登録済み、手段の案内 D86)/ refused(退会者を断る・管理者が削除したメール email_unavailable、文言と問い合わせの道)
// 既定の部品 SignupContinue はこれを呼んで描くだけ。契約 → src/domains/core/auth/API.md「公開 hook」

"use client";

import { useCallback, useState } from "react";

import { continueSignupLink, guidanceOf, signupErrorOf, type SignupGuidance } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";
import { useRouter } from "@/lib/unsavedGuard";

export type SignupLinkOutcome =
  | { kind: "invalid" }
  | ({ kind: "registered" } & SignupGuidance)
  | { kind: "refused"; message: string; contactPath: string | null }
  | { kind: "error"; message: string };

export function useSignupLinkContinue(token: string | null) {
  const router = useRouter();
  const [isContinuing, setIsContinuing] = useState(false);
  const [outcome, setOutcome] = useState<SignupLinkOutcome | null>(token ? null : { kind: "invalid" });

  const continueLink = useCallback(async () => {
    if (!token) return;
    setIsContinuing(true);
    setOutcome(null);
    try {
      const { next } = await continueSignupLink(token);
      router.push(next);
    } catch (error) {
      const { code, details } = signupErrorOf(error);
      if (code === "link_invalid") setOutcome({ kind: "invalid" });
      else if (code === "already_registered") setOutcome({ kind: "registered", ...guidanceOf(details) });
      else if (code === "withdrawn_refused" || code === "email_unavailable") {
        setOutcome({
          kind: "refused",
          message: err(error, ""),
          contactPath: typeof details?.contactPath === "string" ? details.contactPath : null,
        });
      } else setOutcome({ kind: "error", message: err(error, "登録を続けられませんでした") });
      setIsContinuing(false);
    }
  }, [token, router]);

  return { continueLink, isContinuing, outcome } as const;
}
