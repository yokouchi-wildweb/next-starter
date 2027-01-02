import type { Metadata, Viewport } from "next";
import "@/styles/global.css";
import { Suspense } from "react";

import { fontsConfig } from "@/lib/fonts";
import { buildSiteThemeBootstrapScript, siteThemeConfig, SiteThemeSync } from "@/lib/siteTheme";
import { GlobalScreenLoader } from "@/lib/globalLoader";
import { GlobalToast, RedirectToastProvider } from "@/lib/toast";
import { ViewportHeightWatcher } from "@/lib/viewport";
import { GoogleTag } from "@/wiring/googleTag";
import { WebTrackingRoot } from "@/wiring/webTracking";
import { business } from "@/business";
import { AppProviders } from "@/wiring/AppProviders";
import { clientGateState } from "@/featureGate";

import { ROOT_LAYOUT_CONFIG } from "./_layout/config";
import { RootMounts } from "./_layout/RootMounts";

// viewport は root の枠の設定(src/app/_layout/config.ts、上書き src/config/layout/root.config.ts)
export const viewport: Viewport = ROOT_LAYOUT_CONFIG.viewport;

// サイト名・URL・説明・OGP・言語は事業の素性(@/business)
const { seo } = business;
const twitterAccount = seo.twitterHandle ? `@${seo.twitterHandle}` : undefined;

export const metadata: Metadata = {
  metadataBase: new URL(business.url),
  title: {
    default: business.serviceNameShort,
    template: `%s | ${business.serviceNameShort}`,
  },
  description: business.description,
  openGraph: {
    siteName: business.serviceNameShort,
    locale: seo.locale,
    images: [
      {
        url: seo.defaultOgImage,
        width: seo.ogImageSize.width,
        height: seo.ogImageSize.height,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: [seo.defaultOgImage],
    site: twitterAccount,
    creator: twitterAccount,
  },
};

// 設定は静的なので bootstrap script はモジュール評価時に 1 回だけ生成する
const siteThemeBootstrapScript = buildSiteThemeBootstrapScript(siteThemeConfig);

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // サイトテーマ: <html> の dark クラスと data-area は <head> の bootstrap script が body の描画前に決める
  // (location.pathname・保存値・OS 設定から。初回描画のフラッシュなし)。以後は SiteThemeSync が
  // クライアント遷移・切替操作・OS 設定変化のたびに再解決する。root layout は request(headers)を読まない
  // (どのページも同じ静的な殻を出せるように)。判定ロジックは @/lib/siteTheme に一本化
  // (設定の上書き: src/config/lib/siteTheme.config.ts)。

  // 書体: fonts.config.ts(next/font)で読み込んだフォントの variable クラスを <html> に当てる。
  // 何も読み込んでいなければ空(core/typography.css の system スタックで表示)。
  const htmlClassName = fontsConfig.className;

  return (
    <html
      lang={business.htmlLang}
      suppressHydrationWarning
      className={htmlClassName || undefined}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: siteThemeBootstrapScript }} />
      </head>

      <body suppressHydrationWarning className="antialiased font-sans">
        {/* 殻の外へ: URL を読む葉(usePathname)は request ごとに流し込む。fallback null = 見た目は変えない */}
        <Suspense fallback={null}>
          <SiteThemeSync />
        </Suspense>
        <ViewportHeightWatcher />
        <GlobalScreenLoader />
        <GlobalToast />
        {/* Provider の入れ子は src/wiring/AppProviders.tsx(Tooltip → reCAPTCHA → 認証セッション → 管理コマンド → 画像ビューア) */}
        {/* 門番の client への受け渡し: 利用者の枠の値をここで計算して渡す(管理の枠は admin の守りの layout が包み直す) */}
        {/* Provider の入れ子は殻に入る(本体で request を読まない)。枠と本文(children)は request ごとに流し込む */}
        {/* 境界は入れ子ごと包む: 認証セッションの読み(getSessionUser の promise、印がある時は connection() を待つ)を
            境界の内側で始める(Next の文書の形: 要求を読む promise は境界の内側で作る)。入れ子は DOM を出さないので殻は同じ */}
        <Suspense fallback={null}>
          <AppProviders gate={clientGateState("user")}>
            {children}
            {/* 根の常駐の部品(点 rootMounts: <ドメイン>/plugs/rootMounts/、門番で絞る。lib の常駐は上で手で描く、D362) */}
            <RootMounts />
            {/* ブラウザの解析の入口 1 つ(送り先は点 webTrackers、送ってよいかは src/config/lib/webTracking.config.ts)。門番の client の口を読むので内側に置く */}
            <WebTrackingRoot>
              {/* 最初の画面から決まる GA4 の値。子に置く = 送り先が始まる前に届く */}
              <GoogleTag />
            </WebTrackingRoot>
          </AppProviders>
        </Suspense>
        <Suspense fallback={null}>
          <RedirectToastProvider />
        </Suspense>
      </body>
    </html>
  );
}
