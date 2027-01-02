// src/lib/googleTag/config.ts
//
// Google タグの設定(既定 + 上書き)。上書きは src/config/lib/googleTag.config.ts(@lib-config/googleTag)。
// 置き方: src/lib/README.md「設定の届け方」。合成: @/lib/defineConfig
// ID は公開の値: 上書きに process.env.NEXT_PUBLIC_* をその字面で書く(client ではビルド時に埋め込まれる)。lib の中では env を読まない
// 送ってよいかはここでは決めない(@/lib/webTracking の関門)

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/googleTag";

/** 上流が送る成果の名前 */
export type CoreConversionKey = "signup" | "coinPurchase";

export type GoogleTagConfig = {
  /** GA4 の測定 ID(G-XXXXXXX)。空 = GA4 へ送らない */
  measurementId: string;
  /** Google 広告の ID(AW-XXXXXXX)。空 = 広告へ送らない */
  adsId: string;
  /**
   * 広告の成果の名前 → 宛先("AW-XXXXXXX/label")。空 = その成果は送らない。
   * 上書きに書いた名前は自分の成果として足され、useGoogleAdsConversion の fire の名前になる
   */
  conversions: Record<string, string>;
  /** 参照元を無視する戻り先のパス(前方一致、* = 1 区切り分の任意の字)。上書きに書いた物は足される */
  ignoreReferrerPaths: string[];
  /** 参照元を無視するドメイン(サブドメインも)。上書きに書いた物は足される */
  ignoreReferrerDomains: string[];
};

const coreConversions: Record<CoreConversionKey, string> = { signup: "", coinPurchase: "" };

const defaults: GoogleTagConfig = {
  measurementId: "",
  adsId: "",
  conversions: coreConversions,
  // 外の画面を通る決済から戻る画面。参照元が決済の会社になり、GA4 が本来の流入元を上書きするのを防ぐ
  // (stripe.com は Google の分類で「ショッピングサイト」なので Organic Shopping に入ってしまう)。
  // GA4 の管理画面の「除外する参照のリスト」でも防げるが、フォークごとの設定漏れを防ぐためコードで常に無視する
  ignoreReferrerPaths: ["/wallet/*/purchase/callback", "/wallet/*/purchase/complete", "/wallet/*/purchase/failed"],
  // パスでは決まった画面に戻る決済しか拾えない。ログインは始めた任意の画面に戻るので、どこから戻ったかで見る
  ignoreReferrerDomains: [
    // Firebase Auth signInWithRedirect（authDomain 既定 = {project}.firebaseapp.com）
    "firebaseapp.com",
    // リダイレクト型決済プロバイダ
    "stripe.com",
    "fincode.jp",
    "square.site",
    "squareup.com",
    // GMO-PG（fincode カード決済の 3D セキュア認証ページ front.secure.gmopg.jp 等）
    "gmopg.jp",
    // PayPal（JS SDK だがモバイル等でフルページリダイレクトにフォールバックしうる）
    "paypal.com",
    // LINE ログインの認可画面。line.me 全体は無視しない
    // （LINE トーク・公式アカウント配信からの本物の流入まで消えるため）
    "access.line.me",
  ],
};

export const googleTagConfigDef = defineConfig(defaults, {
  label: "googleTag",
  arrays: { ignoreReferrerPaths: "append", ignoreReferrerDomains: "append" },
});

/** 上書きのファイルの型(`export default { ... } satisfies GoogleTagOverride`) */
export type GoogleTagOverride<E extends object = Record<never, never>> = OverrideOf<typeof googleTagConfigDef, E>;

/** 上流の名前 + 上書き O の conversions に書いた名前 */
export type ConversionKeyOf<O> = CoreConversionKey | (O extends { conversions: infer C } ? Extract<keyof C, string> : never);

/** 送れる成果の名前。上書きのファイルに書いた字から決まる(型の宣言を別に書かない) */
export type GoogleAdsConversionKey = ConversionKeyOf<typeof override>;

/** 合成済みの設定(読み込み時に 1 回作る) */
export const googleTagConfig: GoogleTagConfig = googleTagConfigDef.compose(override);
