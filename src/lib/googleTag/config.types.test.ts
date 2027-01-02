// src/lib/googleTag/config.types.test.ts
// 広告の成果の名前の型のテスト(pnpm typecheck で確かめる。pnpm test は *.types.test.* を走らせない)。
// 誤りを期待する行(ts-expect-error の印)が誤りにならなくなったら(= 型が緩んだら)tsc が落ちる。
import type { ConversionKeyOf, GoogleTagOverride } from "./config";
import type { useGoogleAdsConversion } from "./useGoogleAdsConversion";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

// フォークの上書きの形: 名前と宛先(env か字)を書くだけ
const fork = {
  adsId: "AW-1",
  conversions: { signup: process.env.NEXT_PUBLIC_X, reservation: process.env.NEXT_PUBLIC_Y, brochure: "AW-1/label" },
} satisfies GoogleTagOverride;
const empty = {} satisfies GoogleTagOverride;

// 上流の 2 つ + 書いた名前ちょうど
export const added: Equal<ConversionKeyOf<typeof fork>, "signup" | "coinPurchase" | "reservation" | "brochure"> = true;
export const core: Equal<ConversionKeyOf<typeof empty>, "signup" | "coinPurchase"> = true;

// 宛先は字だけ
export const wrong = {
  conversions: {
    // @ts-expect-error 数は書けない
    reservation: 1,
  },
} satisfies GoogleTagOverride;

// fire は在る名前だけを受ける
export function names({ fire }: ReturnType<typeof useGoogleAdsConversion>) {
  fire("signup");
  fire("coinPurchase", { value: 1, currency: "JPY", transactionId: "r1" });
  // @ts-expect-error 打ち間違い
  fire("singup");
}
