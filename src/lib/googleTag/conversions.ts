// src/lib/googleTag/conversions.ts
// Google 広告の成果(コンバージョン)。送れるのは広告の区分(@/lib/webTracking の ads)が開いている間だけ

import { sendWhenAllowed } from "@/lib/webTracking";

import { googleTagConfig, type GoogleAdsConversionKey } from "./config";
import { sendAdsConversion } from "./gtag";

export type { GoogleAdsConversionKey } from "./config";

/** 成果の名前 → 宛先("AW-XXXXXXX/label")。空・undefined = 送らない */
export const GOOGLE_ADS_CONVERSIONS: Readonly<Partial<Record<GoogleAdsConversionKey, string>>> = googleTagConfig.conversions;

type ConversionParams = {
  /** "AW-XXXXXXX/label" 形式の宛先。空なら何もしない */
  sendTo: string | undefined;
  /** 成果の値 */
  value?: number;
  /** 通貨コード(例 "JPY") */
  currency?: string;
  /** 重複して数えないための取引の id(Google の側でも同じ id は 1 回と数える) */
  transactionId?: string;
};

/**
 * 広告の成果を送る低い段の口。広告の区分が許されていれば今送り、同意の回答待ちの間は預かって、許された時に起きた画面の URL で送る。
 * 断られた・区分が閉じている・広告の ID が無い時は送らない。宛先が空なら何もしない(onSettled も呼ばない)。
 * onSettled = 決まった時に 1 回。sent = 広告へ渡したか
 */
export function trackGoogleAdsConversion(
  { sendTo, value, currency, transactionId }: ConversionParams,
  onSettled?: (sent: boolean) => void,
): void {
  if (!sendTo) return;
  const params = {
    send_to: sendTo,
    ...(value !== undefined ? { value } : {}),
    ...(currency !== undefined ? { currency } : {}),
    ...(transactionId !== undefined ? { transaction_id: transactionId } : {}),
  };
  sendWhenAllowed("ads", {
    send: (page) => onSettled?.(sendAdsConversion(params, page)),
    drop: () => onSettled?.(false),
  });
}
