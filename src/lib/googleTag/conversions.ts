// src/lib/googleTag/conversions.ts
// Google 広告の成果(コンバージョン)。送れるのは広告の区分(@/lib/webTracking の ads)が開いている間だけ

import { googleTagConfig } from "./config";
import { sendAdsConversion } from "./gtag";

/** 成果の名前 → 宛先("AW-XXXXXXX/label")。空 = 送らない */
export const GOOGLE_ADS_CONVERSIONS = googleTagConfig.conversions;

export type GoogleAdsConversionKey = keyof typeof GOOGLE_ADS_CONVERSIONS;

type ConversionParams = {
  /** "AW-XXXXXXX/label" 形式の send_to。空（undefined / "")なら no-op */
  sendTo: string | undefined;
  /** コンバージョン値 */
  value?: number;
  /** 通貨コード（例: "JPY"） */
  currency?: string;
  /** 重複計上防止用のトランザクションID */
  transactionId?: string;
};

/**
 * 広告の成果を送る低い段の口。宛先が空・広告の区分が開いていない・広告の ID が無い・サーバーの時は何もしない
 */
export function trackGoogleAdsConversion({ sendTo, value, currency, transactionId }: ConversionParams): void {
  if (!sendTo || typeof window === "undefined") return;
  sendAdsConversion({
    send_to: sendTo,
    ...(value !== undefined ? { value } : {}),
    ...(currency !== undefined ? { currency } : {}),
    ...(transactionId !== undefined ? { transaction_id: transactionId } : {}),
  });
}
