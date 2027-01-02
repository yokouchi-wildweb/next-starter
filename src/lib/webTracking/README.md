# webTracking

## Overview

ブラウザの解析の入口(`@/lib/webTracking`、client)。見られたページと任意の事件を、許された送り先へ配る。業者を知らない。

- 送る物の区分は 3 つ: `measurement`(計測 = 見られたページ・`trackEvent`)・`ads`(広告の成果)・`recording`(画面の録画)
- 送り先は区分のどれか 1 つに属し、その区分が許されるまで script も読み込まない
- 区分の関門の値は設定に 1 つずつ: `"off"`(既定、送らない)・`"consent"`(同意が出るまで送らない)・`"always"`(同意を待たずに送る)
- 管理画面の DAU などサーバー側の集計(`domains/core/analytics`)は別物で、この関門の対象外

## Usage

### 事件を送る

```ts
import { trackEvent } from "@/lib/webTracking";

trackEvent("button_click", { place: "hero" });
```

- 許された `measurement` の送り先だけに届く。許されていない間の事件は捨て、後から送らない
- 表示した直後(`useEffect`)に呼んでもよい。最初の画面の準備が済むまでの分は預かり、page_view の後に送る(50 件まで)

### 同意バナー / CMP をつなぐ(fork)

状態はこのタブのメモリにだけある。選択の保存はバナー / CMP が持ち、読み込み時(保存済みの選択)と選択が変わった時に `setWebTrackingConsent` を呼ぶ。

```tsx
"use client";
import { useEffect } from "react";
import { setWebTrackingConsent, useWebTrackingConsent } from "@/lib/webTracking";
import { useLocalStorage } from "@/lib/browserStorage";

export function TrackingConsentBanner() {
  const [stored, setStored] = useLocalStorage("tracking-consent", "");
  const { rule, consent } = useWebTrackingConsent("measurement");

  useEffect(() => {
    if (stored === "granted" || stored === "denied") setWebTrackingConsent({ measurement: stored });
  }, [stored]);

  if (rule !== "consent" || consent !== "unknown") return null;
  return (/* setStored("granted") / setStored("denied") を呼ぶボタン */ null);
}
```

- 区分は別々に渡せる(`{ measurement: "granted", ads: "denied" }`)。書かない区分は変わらない
- 1 つの答えで全部を決めるバナーは、`"consent"` にした区分を全部書く

## API

- `trackEvent(eventName, eventParams?)`
- `setWebTrackingConsent({ measurement?, ads?, recording? })` — 値は `"granted"` | `"denied"` | `"unknown"`。変わった時だけ購読者に 1 回知らせる
- `getWebTrackingConsent(category)` — 今の同意(初めは `"unknown"` = 送らない側)
- `subscribeWebTrackingConsent(listener)` — 変化の購読。戻り値で解除
- `isWebTrackingAllowed(category)` — 今送ってよいか
- `decideWebTrackingAllowed(rule, consent)` — 判定の純関数
- `useWebTrackingConsent(category)` — `{ rule, consent, allowed }` を購読するフック
- `<WebTrackingProvider webTrackers={[{ plug }]}>` — 根に 1 度だけ置く部品。DOM は出さない
- `WebTracker` — 送り先の約束(`name`・`category`・`isConfigured`・`start`・`stop`・`resume`・`pageView?`・`event?`)。`WebTrackingPage` = `{ path, location, title, referrer }`

## Extension

- 設定: 既定 `src/lib/webTracking/config.ts`、上書き `src/config/lib/webTracking.config.ts`(= `@lib-config/webTracking`)。鍵 `measurement`・`ads`・`recording`

## Internals

中心は `hub.ts`(React を知らない)。

- 許可の判定は中心だけがする。送り先は呼ばれたら送る
- `start` は許可の後に 1 回だけ。多くの業者の script は読み込んだ時点で送り始めるため、許可まで読み込まない
- 取り消し → `stop`、また許す → `resume`。止まっている間は page_view も事件も届かない
- page_view は最初の表示と、パスか `?` の後が変わるごとに、動いている送り先へ 1 回ずつ
  - 同じ URL の知らせは数えない(React の開発時の二重の実行で増えない)。`#` だけの変化も数えない
  - 後から許された送り先には、今の画面の分を 1 回だけ届ける。前の画面の分は送らない
- 送り先が投げた誤りは console に 1 行出し、画面とほかの送り先は続ける。`start` で投げた送り先は以後呼ばない

## Verification

- `src/lib/webTracking/consent.test.ts`(判定の組み合わせ・購読・既定と上書き)
- `src/lib/webTracking/hub.test.ts`(偽の送り先で、許可・取り消し・再開・page_view の回数・預かり・誤り)
- `src/lib/webTracking/WebTrackingProvider.test.tsx`(根の部品が URL の変化ごとに 1 回知らせる)
