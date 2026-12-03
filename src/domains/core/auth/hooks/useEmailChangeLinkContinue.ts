// src/domains/core/auth/hooks/useEmailChangeLinkContinue.ts
//
// メールの変更・登録のリンクの着地(/auth/continue?t=…&k=email_change)の公開 hook(auth.account、D65 D81)。
// リンクは開いただけでは使わない: 『続ける』を押した時だけ POST /api/auth/links/email-change で使い切る(セッションは要らない、出し直さない)。
// 結果は同じ画面に: done(新しいアドレスと移り先 next)/ invalid(期限切れ・使用済み)/ taken(ほかの人が先に使った)/ error。
// 既定の部品 EmailChangeContinue はこれを呼んで描くだけ

"use client";

import { useCallback, useState } from "react";

import { authConfig } from "@/domains/core/auth/config";
import { continueEmailChangeLink } from "@/domains/core/auth/services/client/account";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";

export type EmailChangeLinkOutcome =
  | { kind: "done"; email: string; next: string }
  | { kind: "invalid" }
  | { kind: "taken" }
  | { kind: "error"; message: string };

export function useEmailChangeLinkContinue(token: string | null) {
  const [isContinuing, setIsContinuing] = useState(false);
  const [outcome, setOutcome] = useState<EmailChangeLinkOutcome | null>(token ? null : { kind: "invalid" });

  const continueLink = useCallback(async () => {
    if (!token || isContinuing) return;
    setIsContinuing(true);
    setOutcome(null);
    try {
      const { email, next } = await continueEmailChangeLink(token);
      setOutcome({ kind: "done", email, next });
    } catch (error) {
      const { code } = signupErrorOf(error);
      if (code === "link_invalid") setOutcome({ kind: "invalid" });
      else if (code === "email_taken") setOutcome({ kind: "taken" });
      else setOutcome({ kind: "error", message: err(error, authConfig.account.texts.continueFailed) });
    } finally {
      setIsContinuing(false);
    }
  }, [token, isContinuing]);

  return { continueLink, isContinuing, outcome } as const;
}
