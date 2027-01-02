"use client";

// src/lib/googleTag/useGoogleAdsConversion.ts

import { useCallback, useRef } from "react";

import { GOOGLE_ADS_CONVERSIONS, trackGoogleAdsConversion, type GoogleAdsConversionKey } from "./conversions";

/** 1 件の成果の状態。holding = 同意の回答などを待って預かり中 / sent = 広告へ渡した / dropped = 許されず捨てた(後で許されても送らない) */
type FireState = "holding" | "sent" | "dropped";

/** 取引の id を持つ成果の状態。module に置くので、mount をまたいでも・再描画でも・StrictMode の二重の実行でも 1 回 */
const transactions = new Map<string, FireState>();

type FireOptions = {
  value?: number;
  currency?: string;
  /** 在れば成果の名前と取引の id の単位で 1 回(購入など)。無ければ mount あたり成果の名前ごとに 1 回 */
  transactionId?: string;
};

/**
 * 名前つきの広告の成果を送るフック。宛先・二重の防ぎ・同意の待ちはここが持ち、送る所は名前を渡すだけ。
 * 名前 = 上流の signup・coinPurchase と、上書き src/config/lib/googleTag.config.ts の conversions に書いた名前。
 * 宛先が空の名前は何もしない
 *
 * @example mount あたり 1 回
 * ```tsx
 * const { fire } = useGoogleAdsConversion();
 * useEffect(() => { if (isValidTransition) fire("signup"); }, [isValidTransition, fire]);
 * ```
 *
 * @example 取引の id ごとに 1 回
 * ```tsx
 * fire("coinPurchase", { value: paymentAmount, currency: "JPY", transactionId: requestId });
 * ```
 */
export function useGoogleAdsConversion() {
  const mounted = useRef(new Map<string, FireState>());

  const fire = useCallback((key: GoogleAdsConversionKey, options: FireOptions = {}): void => {
    const sendTo = GOOGLE_ADS_CONVERSIONS[key];
    if (!sendTo) return;

    const { transactionId } = options;
    const states = transactionId ? transactions : mounted.current;
    const id = transactionId ? `${key}:${transactionId}` : key;
    if (states.has(id)) return;
    states.set(id, "holding");
    trackGoogleAdsConversion({ sendTo, ...options }, (sent) => states.set(id, sent ? "sent" : "dropped"));
  }, []);

  return { fire };
}
