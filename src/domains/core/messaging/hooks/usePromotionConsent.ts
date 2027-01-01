"use client";

// src/domains/core/messaging/hooks/usePromotionConsent.ts
//
// 本人の宣伝のメールの同意(公開の hook、D232: 後から同意を取る道は部品と hook だけ。上流の画面・枠には置かない)。
// open = 門 messagingPromotionEmail(閉なら部品を出さない)/ state = granted | withdrawn | null / text = チェックの文言(設定の値)。
// grant(surface) = 本人が同意する(surface = 取った画面の鍵、履歴に残る)。応答(同意の後の今)を SWR のキャッシュにそのまま書く。
// 取り下げは無い(止まるのは宣伝のメールの配信停止リンクだけ)

import { useCallback } from "react";
import useSWR from "swr";

import { useDomainMutation } from "@/lib/crud";

import { getPromotionConsent, grantPromotionConsent, type PromotionConsentView } from "../services/client/promotionConsentClient";
import { MESSAGE_PROMOTION_CONSENT_GRANT_KEY, MESSAGE_PROMOTION_CONSENT_KEY } from "./messagingKeys";

export function usePromotionConsent(options: { enabled?: boolean } = {}) {
  const { enabled = true } = options;
  const query = useSWR<PromotionConsentView>(enabled ? MESSAGE_PROMOTION_CONSENT_KEY : null, () => getPromotionConsent());
  const mutation = useDomainMutation<PromotionConsentView, string>(MESSAGE_PROMOTION_CONSENT_GRANT_KEY, (surface) =>
    grantPromotionConsent(surface),
  );
  const { mutate } = query;
  const { trigger } = mutation;

  const grant = useCallback(
    async (surface: string) => {
      const next = await trigger(surface);
      await mutate(next, { revalidate: false });
      return next;
    },
    [trigger, mutate],
  );

  return {
    open: query.data?.open ?? false,
    state: query.data?.state ?? null,
    text: query.data?.text ?? "",
    /** 一度でも同意の今を受け取ったか(open が false なのが門の閉か未取得かの見分け。enabled: false は false) */
    isLoaded: query.data !== undefined,
    isLoading: query.isLoading,
    error: query.error ?? mutation.error ?? null,
    grant,
    isGranting: mutation.isMutating,
  };
}
