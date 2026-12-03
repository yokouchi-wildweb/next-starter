// src/domains/core/auth/components/InAppBrowserGuide/index.tsx
// アプリ内ブラウザの案内の部品(D64 (3)): 今のブラウザで使えないログインの方法(提供元の項目の inAppBrowserUsable が false)の
// 上に、案内と『外のブラウザで開く』を出す。方法のボタンは押せるまま(部品はボタンを持たない、画面が並べる)。
// - 出さない時: アプリ内ブラウザの外 / 使えない方法が無い / 見分ける前(サーバーの描画と最初の描画)
// - 移る手段が無い時(iPhone ほか)はボタンの代わりに手順の文(設定 inAppBrowser.texts.iosSteps)
// 文言は設定 authConfig.inAppBrowser.texts。置くのはログインの画面と用途を足す画面(呼び手が方法の一覧を渡す)

"use client";

import { Button } from "@/components/Button/Button";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { authConfig } from "@/domains/core/auth/config";
import { useInAppBrowser } from "@/domains/core/auth/hooks/useInAppBrowser";

export type InAppBrowserGuideProvider = {
  /** 提供元の項目の名前 */
  name: string;
  /** 画面に出す名前(案内の文の {providers} に入る) */
  label: string;
  /** アプリ内ブラウザで使えるか(提供元の項目の宣言) */
  inAppBrowserUsable: boolean;
};

export type InAppBrowserGuideProps = {
  /** 画面に並ぶ方法(並びはそのまま。使えない物の名前だけが文に入る) */
  providers: readonly InAppBrowserGuideProvider[];
};

export function InAppBrowserGuide({ providers }: InAppBrowserGuideProps) {
  const { detection, inside, reopen } = useInAppBrowser();
  const unusable = providers.filter((provider) => !provider.inAppBrowserUsable);

  if (!inside || !detection?.reopen || unusable.length === 0) {
    return null;
  }

  const { texts } = authConfig.inAppBrowser;
  const names = unusable.map((provider) => provider.label).join("、");

  return (
    <Stack gap="sm" className="rounded-md border border-warning" padding="md" data-slot="in-app-browser-guide">
      <Para size="sm" className="my-0">
        {texts.guide.replace("{providers}", names)}
      </Para>
      {detection.reopen.kind === "text" ? (
        <Para size="sm" tone="muted" className="my-0 break-all">
          {texts.iosSteps}
          <br />
          {detection.reopen.value}
        </Para>
      ) : (
        <Button type="button" variant="outline" className="w-full" onClick={reopen}>
          {texts.reopenLabel}
        </Button>
      )}
    </Stack>
  );
}
