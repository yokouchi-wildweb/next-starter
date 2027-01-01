// src/domains/core/purchaseRequest/services/client/sdkLaunchers/loadSdkScript.ts
//
// 決済の SDK のスクリプトをページに 1 つ足して、使えるようになるまで待つ。各ローダー(paypal / paidy …)が使う。
// - 失敗 = 読み込みの失敗と、読めたのに SDK の入口(window.<名前>)が無いとき。どちらも足した要素を外して投げるので、次の呼び出しは新しい要素で読み直せる
// - 同時の呼び出しと成功の使い回しは持たない。呼び手が @/utils/sharedLoad の createSharedLoad で包む(失敗は覚えない)

"use client";

export type SdkScript = {
  src: string;
  charset?: string;
  /** SDK が使えるか(例: () => !!window.Paidy)。既に使えるならスクリプトを足さない */
  isReady: () => boolean;
  /** 失敗の文(開発者向け。画面には出ない) */
  failure: string;
};

export async function loadSdkScript({ src, charset, isReady, failure }: SdkScript): Promise<void> {
  if (typeof window === "undefined") throw new Error(`${failure}（window が無い環境では読めません）`);
  if (isReady()) return;

  const script = document.createElement("script");
  script.src = src;
  if (charset) script.charset = charset;
  script.async = true;
  try {
    await new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(failure));
      document.head.appendChild(script);
    });
    if (!isReady()) throw new Error(`${failure}（スクリプトは読めましたが、SDK の入口がありません）`);
  } catch (error) {
    script.remove();
    throw error;
  }
}
