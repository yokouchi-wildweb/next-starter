# googleTag

## Overview

- Google タグ(gtag.js)1 本で、GA4 と Google 広告へ送る。解析の入口 `@/lib/webTracking` の送り先の項目 2 つ
  - `plugs/webTrackers/ga4.ts`: 区分 `measurement`。page_view と `trackEvent` を GA4 の ID だけへ送る
  - `plugs/webTrackers/googleAds.ts`: 区分 `ads`。広告の ID の登録・再訪の広告のための page_view・広告の成果
- 送ってよいかは `src/config/lib/webTracking.config.ts` の区分で決まる。ID を入れただけでは何も読み込まない
- 広告の区分が開いていない間は、GA4 のデータも広告に使わせない(Internals「広告を断る印」)
- 決まりは `.claude/rules/items/lib/googleTag.md`

## Usage

準備の手順: [docs/setup/services/googleTag.md](../../../docs/setup/services/googleTag.md)

env(上書き `src/config/lib/googleTag.config.ts` が読む):

- `NEXT_PUBLIC_GOOGLE_TAG_ID`(`G-XXXXXXX`): GA4 の測定 ID
- `NEXT_PUBLIC_GOOGLE_ADS_ID`(`AW-XXXXXXX`): Google 広告の ID
- `NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_SIGNUP`・`NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_COIN_PURCHASE`(`AW-XXXXXXX/label`): 成果の宛先

事件を送る: `@/lib/webTracking` の `trackEvent`。

広告の成果を送る所(core):

- 登録の完了 `domains/core/auth/hooks/useSignupComplete`: 正当な遷移の時だけ `fire("signup")`
- コイン購入の完了 `domains/core/purchaseRequest/components/PurchaseComplete`: `status === "completed"` で `fire("coinPurchase", { value, currency: "JPY", transactionId })`

## API

- `useGoogleAdsConversion()` → `{ fire(名前, { value?, currency?, transactionId? }?) }` — 名前つきの成果を送るフック。`transactionId` があれば名前と取引の単位で、無ければ mount あたり名前ごとに 1 回
  - 同意の回答待ちの間の成果はこのタブで預かり、許された時に、起きた画面の URL で送る。断られた・区分 `ads` が閉じている時は捨て、後で許されても送らない
  - 宛先が空の名前は何もしない
- `trackGoogleAdsConversion({ sendTo, value?, currency?, transactionId? }, onSettled?)` — 低い段の口(二重の防ぎは無い)。`onSettled(sent)` は決まった時に 1 回
- 型 `GoogleAdsConversionKey` = 上流の `signup`・`coinPurchase` と、上書きの `conversions` に書いた名前
- `GOOGLE_ADS_CONVERSIONS` — 設定の `conversions`(名前 → 宛先)
- `resolveLinkCampaign(search, channels)` → `{ campaign_source, campaign_medium } | null` — 招待などの独自の流入の判定(userAcquisition のテストが同じ表で突き合わせる)
- `GoogleTagChannelDefinition` = `{ param, kind: "clickId" | "link", channel: { source, medium } | null }`

## Extension

### 自分の広告の成果を足す

1. 上書き `src/config/lib/googleTag.config.ts` の `conversions` に名前と宛先を 1 行書く

```ts
conversions: {
  // …上流の 2 行
  reservation: process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_RESERVATION,
},
```

2. 送る所で `fire("reservation")`。名前は上書きの字から型になり、補完が出て、無い名前は型で落ちる(型の宣言は要らない)

- 宛先(`AW-XXXXXXX/label`)は公開の値なので字のまま書いてもよい。開発と本番で分けるなら env にする
- 部品の中では、フックを読む所を container か hook に置く(lint core-ui-guards)

### 設定と判別表

- 設定: 既定 `src/lib/googleTag/config.ts`、上書き `src/config/lib/googleTag.config.ts`(= `@lib-config/googleTag`)。鍵 `measurementId`・`adsId`・`conversions`・`ignoreReferrerPaths`・`ignoreReferrerDomains`
  - `ignoreReferrerPaths` / `ignoreReferrerDomains`: 自分の決済・外部ログインの戻り先を書くと既定に足される。パスは前方一致で `*` = 1 区切り(例 `"/orders/*/return"`)、ドメインはサブドメインも当たる
- 流入元の判別表に行を足す: 点 `googleTagChannels` の項目(宣言 `./extensionPoints.ts`)

## Internals

### 登録と送信

- script は 1 本。初めて許された区分の ID で読み込み、もう 1 つの ID は後から登録する
- 自動の page_view はどちらの ID も切る。page_view を送るのは中心の知らせだけで、GA4 と広告は別の宛先(`send_to`)の 1 回ずつ
- 鍵を消した URL を、script が自分の URL を読む前に `set` で教える。こちらが送る物には同じ値を直にも付ける。gtag が自分で出す事件(`user_engagement`)にも `set` が効く(2027-01 に実ブラウザで見た)。スクロールなどの拡張計測の事件は、本物のプロパティが要るので見ていない
- GA4 の取り消し = 公式の `window["ga-disable-<ID>"]`

### 広告を断る印

同意の印 `ad_storage`・`ad_user_data`・`ad_personalization` を、script の読み込みの前に `denied` で置く。区分 `ads` が開けば `granted` に、取り消しで `denied` に戻す。広告の ID が無くても働くので、GA4 の広告向けの機能(再訪の広告など)を使うリポは区分 `ads` を開ける。

### 外部リダイレクト戻りのリファラー無視(ignore_referrer)

リダイレクト型決済(Stripe / fincode / Square)や Firebase Auth の `signInWithRedirect`(authDomain 既定 = `{project}.firebaseapp.com`)から戻ると、リファラーが中間ドメインになり GA4 がセッション参照元を上書きする(stripe.com は Google の参照元カテゴリで「ショッピングサイト」扱いのため Organic Shopping に振り分けられ、広告・検索等の本来の流入元が失われる。firebaseapp.com はソーシャルログインのたびに referral として記録される)。

対策として、最初に開いた画面が以下のいずれかに該当する場合、GA4 の `config` に `ignore_referrer: true` を付与し、元の流入元セッションを維持する(env 設定不要で全プロジェクトに自動適用):

1. パス判定: ランディング時のパスが `/wallet/{slug}/purchase/{callback|complete|failed}` に一致(リファラーが取れない環境でも決済戻りを拾うフォールバック)
2. リファラードメイン判定: `document.referrer` のドメインが denylist に一致(サブドメイン込み)。既定: `firebaseapp.com` / `stripe.com` / `fincode.jp` / `square.site` / `squareup.com` / `gmopg.jp`(fincode カード決済の 3DS 認証ページ)/ `paypal.com` / `access.line.me`(LINE ログイン認可画面。LINE トーク等からの本物の流入を消さないよう `line.me` 全体は無視しない)。認証戻りは任意のページに着地するためパスでは判定できず、こちらでカバーする

- GA4 管理画面の「除外する参照のリスト」(管理 → データストリーム → タグ設定を行う)にも同じドメインを登録できる(二重設定は無害)。コード側対策はこの lib 経由のタグ計測にのみ効く(Firebase Analytics が先に page_view を送るケースや GTM 直貼りには効かない)
- Firebase Auth のリファラー問題の根本対策は authDomain をアプリ自身のドメインにして `/__/auth/*` をプロキシする構成(Google 推奨・ITP 対策も兼ねる)。インフラ構成に依存するため downstream 判断
- 決済ページ滞在が 30 分を超えた場合のセッション分断はどちらの方法でも防げない(GA4 仕様)

### 招待リンク流入の独自チャンネル分類(campaign_source/medium)

GA4 は utm_* / クリック ID しか流入元判定に使わず、招待リンク(`?invite=CODE`、userAcquisition/referral 参照)の独自パラメータは無視される。X 等でシェアされた招待リンクからの流入が「t.co / referral」や「(direct) / (none)」に分類されてしまうため、この lib はランディング URL が invite のみ(utm_* もクリック ID も無い)の場合、GA4 config に `campaign_source` / `campaign_medium`(既定: `invite` / `invite`)と `ignore_referrer: true` を付与し、独自チャンネルとしてセッションを分類させる。

- 判別表は server の結び目 `wireGoogleTag`(`./wire.ts`)が `GoogleTagLanding` に渡す。値のある `link` の行のうち表の先の行の channel を送り、`clickId` の行・UTM があれば何もしない。渡さなければ何も足さない
- root layout が描く生成物 `src/wiring/googleTag.ts` の `GoogleTag` は、点 `googleTagChannels`(宣言 `./extensionPoints.ts`、項目の型 `GoogleTagChannelSource`)の項目の表を結び目 `wireGoogleTag`(`./wire.ts`)でつないだ版。上流の項目は userAcquisition の公開の口 `getChannelDefinitions()`(流入経路のドメインが閉じていれば門番が項目を外して空の表、紹介の機能が閉じていれば招待の行は出ない)
- 優先順位はサービス側 DB 解析(userAcquisition の `classifyVisit`、同じ表)と同一(UTM > クリック ID > invite)。utm 併記リンクでは何もしない(GA 本来の判定を尊重)
- GA 管理画面の設定は不要。チャンネルグループ表示で「invite」を独自チャンネルにまとめたい場合のみ、source=invite を条件にしたカスタムチャンネルグループを作成する(任意)
- GA4 のチャンネルグループルールは独自パラメータを条件にできないため、GA 側設定だけではこの分類は実現できない(このコード側対応が唯一の自動化手段。ignore_referrer と同じく、この lib 経由のタグ計測にのみ効く)

## Verification

- `src/lib/googleTag/gtag.test.ts`・`gtag.adsOnly.test.ts`(登録の順と中身・宛先・広告を断る印・取り消しと再開)
- `src/lib/googleTag/useGoogleAdsConversion.test.tsx`(表示の直後・回答待ち・二重の防ぎ・断られた時)と `config.types.test.ts`(成果の名前の型。`pnpm typecheck` が見る)
- `src/lib/googleTag/landing.test.ts`(参照元の無視・独自の流入元)
