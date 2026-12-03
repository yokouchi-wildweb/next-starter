// src/domains/core/auth/hooks/useClaimTicket.ts
//
// 『そのアカウントでログインしてつなぐ』の公開 hook(auth.account、D91 (c))。外部ログインが本登録済みのメールに当たって /login に戻った人が、
// いつもの方法でログインした後の画面(/mypage/connections/claim)で、『つなぐ』を押した時だけ POST /api/me/connections/claim-ticket を呼ぶ。
// 成功 = つないだ提供元の名前を返し、行き先 next へページの読み直し(利用者のログインの方法が変わる)。
// 失敗は outcome: invalid(券が無い・期限切れ)/ heldByOther(その外部アカウントはほかの人の物)/ limit(上限)/ error。
// 既定の部品 ConnectionClaim はこれを呼んで描くだけ

"use client";

import { useCallback, useState } from "react";

import { authConfig } from "@/domains/core/auth/config";
import { claimTicket } from "@/domains/core/auth/services/client/connections";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";
import { reloadTo } from "@/lib/url";

export type ClaimTicketOutcome =
  | { kind: "done"; provider: string }
  | { kind: "invalid" }
  | { kind: "heldByOther" }
  | { kind: "limit" }
  | { kind: "error"; message: string };

export function useClaimTicket({ next }: { next: string }) {
  const [isClaiming, setIsClaiming] = useState(false);
  const [outcome, setOutcome] = useState<ClaimTicketOutcome | null>(null);

  const claim = useCallback(async () => {
    if (isClaiming) return;
    setIsClaiming(true);
    setOutcome(null);
    try {
      const { provider } = await claimTicket();
      setOutcome({ kind: "done", provider });
      reloadTo(next);
    } catch (error) {
      const { code } = signupErrorOf(error);
      if (code === "ticket_invalid") setOutcome({ kind: "invalid" });
      else if (code === "held_by_other") setOutcome({ kind: "heldByOther" });
      else if (code === "limit_reached") setOutcome({ kind: "limit" });
      else setOutcome({ kind: "error", message: err(error, authConfig.connectionsDisplay.texts.claimFailed) });
      setIsClaiming(false);
    }
  }, [isClaiming, next]);

  return { claim, isClaiming, outcome } as const;
}
