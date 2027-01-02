# webTracking

## Overview

ブラウザの解析の入口(`@/lib/webTracking`、client)。見られたページと任意の事件を、許された送り先へ配る。業者を知らない。

- 使う物は、この入口と送り先の ID だけ。**要らない物**: Firebase のアナリティクス・Google タグ マネージャー・業者の画面が出す貼り付け用の script(足すと二重に数えられ、区分の許可も効かない)
- 準備の手順(ID の取り方・業者の画面で切る物・独自の事件をレポートで見る登録): [docs/setup/services/googleTag.md](../../../docs/setup/services/googleTag.md)
- 送る物の区分は 3 つ: `measurement`(計測 = 見られたページ・`trackEvent`)・`ads`(広告の成果)・`recording`(画面の録画)
- 送り先は区分のどれか 1 つに属し、その区分が許されるまで script も読み込まない
- 区分の関門の値は設定に 1 つずつ: `"off"`(既定、送らない)・`"consent"`(同意が出るまで送らない)・`"always"`(同意を待たずに送る)
- 送り先は増設点 `webTrackers` の項目。上流は GA4 と Google 広告(`src/lib/googleTag`)・Microsoft Clarity(`src/lib/clarity`)。ID はそれぞれの設定で、ID が無い送り先は動かない
- 根の layout が生成物 `src/wiring/webTracking.ts` の `WebTrackingRoot` を 1 度だけ描く
- URL に載った鍵(使い捨てのリンクの値など)は、送り先へ渡す前に消す
- 管理画面の DAU などサーバー側の集計(`domains/core/analytics`)は別物で、この関門の対象外

## Usage

### 事件を送る

```ts
import { trackEvent } from "@/lib/webTracking";

trackEvent("button_click", { place: "hero" });
```

- 許された `measurement` の送り先だけに届く。許されていない間の事件は捨て、後から送らない
- 画面を移った直後の事件も、新しい画面の page_view の後に、新しい画面の URL で届く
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
- `sendWhenAllowed(category, { send(page), drop? })` — 1 回だけの大事な物(広告の成果など)を、区分が許されたら送る。許されていれば今、最初の画面の準備の前と同意の回答待ちの間は預かり(50 件まで)、断られた・送らない区分なら `drop`。`page` = 頼んだ時の画面
- `setWebTrackingConsent({ measurement?, ads?, recording? })` — 値は `"granted"` | `"denied"` | `"unknown"`。変わった時だけ購読者に 1 回知らせる
- `getWebTrackingConsent(category)` — 今の同意(初めは `"unknown"` = 送らない側)
- `subscribeWebTrackingConsent(listener)` — 変化の購読。戻り値で解除
- `isWebTrackingAllowed(category)` — 今送ってよいか
- `isWebTrackingPending(category)` — 同意を待つ区分で、まだ回答が無いか
- `decideWebTrackingAllowed(rule, consent)` — 判定の純関数
- `useWebTrackingConsent(category)` — `{ rule, consent, allowed }` を購読するフック
- `<WebTrackingProvider webTrackers={[{ plug }]}>` — 根に 1 度だけ置く部品。DOM は出さない
- `WebTracker` — 送り先の約束(`name`・`category`・`isConfigured`・`start(page, { secretParams })`・`stop`・`resume`・`pageView?`・`event?`・`readsUrl?`)。型だけの入口 `@/lib/webTracking/points`。`WebTrackingPage` = `{ path, location, title, referrer }`

## Extension

- 設定: 既定 `src/lib/webTracking/config.ts`、上書き `src/config/lib/webTracking.config.ts`(= `@lib-config/webTracking`)。鍵 `measurement`・`ads`・`recording`・`secretParams`
  - `secretParams`: 値が鍵の引数の名前。既定 `t`・`token`・`code` に足される。URL に鍵を載せる画面を足したら、その引数の名前を書く
- 送り先を足す: 自分のドメインか lib の `plugs/webTrackers/<名前>.ts` に `export const tracker: WebTracker`(型は `@/lib/webTracking/points`)→ `pnpm generate extensions`

```ts
export const tracker: WebTracker = {
  name: "acme",
  category: "measurement", // 区分は 1 つ。違う区分の物も送る業者は、項目を分ける
  isConfigured: () => acmeConfig.id !== "",
  start: (page) => { /* script を読み込む。自動の page_view は切り、URL は page.location を教える */ },
  stop: () => { /* 業者が自分で送る物も止める */ },
  resume: () => {},
  pageView: (page) => {},
  event: (name, params) => {},
};
```

- 業者の script が自分で `location` を読み、渡す値を替えられないなら `readsUrl: true`。`start(page, { secretParams })` の名前を、業者の側の値を伏せる設定へ渡す

## Internals

中心は `hub.ts`(React を知らない)。

- 許可の判定は中心だけがする。送り先は呼ばれたら送る
- `start` は許可と最初の画面が揃った後に 1 回だけ。多くの業者の script は読み込んだ時点で送り始めるため、許可まで読み込まない
- 取り消し → `stop`、また許す → `resume`。止まっている間は page_view も事件も届かない
- page_view は最初の表示と、パスか `?` の後が変わるごとに、動いている送り先へ 1 回ずつ
  - 今の URL は `window.location` の 1 か所から読む。根の部品の知らせの時と、事件・`sendWhenAllowed` の時に確かめ、変わっていれば page_view を先に届ける(移動の直後は、移った先の部品の効果が根の部品の効果より先に走る)
  - 題名は移動の直後に空になる(Next が後から入れる)。空の間だけ page_view を待たせ、事件と `sendWhenAllowed` の分は起きた順でその後ろに並べる(それぞれ 50 件まで)
    - 題名が入ったら送る。2 秒で入らなければ空のまま送り、送り直さない
    - 次の画面へ移る時と画面を閉じる時(`pagehide`)は待たずに、起きた画面の URL で送る
    - 待つ間に許可が取り消されたら、その分は送らない
    - 送り先の `start`・`stop`・`resume` は待たせない
  - 同じ URL の知らせは数えない(React の開発時の二重の実行で増えない)。`#` だけの変化も数えない
  - 後から許された送り先には、今の画面の分を 1 回だけ届ける。前の画面の分は送らない。参照元は最初に開いた時の `document.referrer`
- 鍵の消し方(`secretParams.ts`): 名前が `secretParams` に在る引数と、値の中の URL(戻り先など)が鍵を持つ引数を丸ごと消す。`readsUrl` の送り先は、鍵の載った画面と、`document.referrer` に鍵が在る間は始めず、動いていれば止める
  - アプリの中の移動では、業者の script が止めるより先に新しい URL を読んで送りうる。中心は鍵の引数の名前を `start` の 2 つ目の引数で渡すので、`readsUrl` の送り先はそれを業者の伏せる設定へ渡す(送り先がこの lib の設定を自分で読まない)
- 送り先が投げた誤りは console に 1 行出し、画面とほかの送り先は続ける。`start` で投げた送り先は以後呼ばない

## Verification

- `src/lib/webTracking/consent.test.ts`(判定の組み合わせ・購読・既定と上書き)
- `src/lib/webTracking/hub.test.ts`(偽の送り先で、許可・取り消し・再開・page_view の回数・預かり・題名の待ち・鍵の載った画面・誤り)
- `src/lib/webTracking/secretParams.test.ts`(鍵の消し方)
- `src/lib/webTracking/WebTrackingProvider.test.tsx`(URL の変化ごとに 1 回・移動の直後の事件の順・URL の字の形の違い)
