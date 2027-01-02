# Google タグ(アクセス解析 GA4 と Google 広告の成果)

ブラウザのアクセス解析の全体の手順はこのページ。画面の録画だけは [clarity](clarity.md)。

## 仕組み

- 解析の入口は 1 つ(`src/lib/webTracking`)。見られたページと事件を、許された送り先(GA4・Google 広告・Clarity)へ配る
- 使うのは Google タグの 1 本だけ。次の物は要らない。足すと同じ GA4 に二重に数えられる
  - Firebase のアナリティクス(Firebase の画面で勧められても有効にしない、[firebase](firebase.md))
  - Google タグ マネージャー(GTM)や、Google の画面が出す貼り付け用の script
- **ID を入れただけでは何も送らない**。送ってよいかは、`src/config/lib/webTracking.config.ts` の区分ごとの値で決める

| 区分 | 送る物 | 値 |
| --- | --- | --- |
| `measurement` | 見られたページ・独自の事件(GA4) | `"off"`(既定、送らない)・`"consent"`(同意が出るまで送らない)・`"always"`(同意を待たずに送る) |
| `ads` | 広告の成果・再訪の広告(Google 広告) | 同じ |
| `recording` | 画面の録画(Clarity) | 同じ |

- 区分 `ads` が開いていない間は、GA4 のデータも広告に使わせない。GA4 の広告向けの機能(再訪の広告など)を使うなら `ads` を開ける
- 管理画面の DAU など、サーバー側の集計とは別物

## 持ち帰る値

- `NEXT_PUBLIC_GOOGLE_TAG_ID` — GA4 の測定 ID(`G-` で始まる)(how: console)・秘密でない(secret: false)
- `NEXT_PUBLIC_GOOGLE_ADS_ID` — 任意。Google 広告の ID(`AW-` で始まる)(how: console)・秘密でない(secret: false)
- `NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_SIGNUP` — 任意。会員登録の成果の宛先(`AW-XXXXXXX/label`)(how: console)・秘密でない(secret: false)
- `NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_COIN_PURCHASE` — 任意。コイン購入の成果の宛先(同じ形)(how: console)・秘密でない(secret: false)

## 手順

画面の名前は 2027-01 時点の理解(要確認)。

### 1. GA4

1. [Google アナリティクス](https://analytics.google.com/) でプロパティを作り、データ ストリームに「ウェブ」を足す。既に在るプロパティはそのまま使える
2. 出た測定 ID を `NEXT_PUBLIC_GOOGLE_TAG_ID` に入れる(`.env.development` / `.env.production` と配備先)。`NEXT_PUBLIC_` の値はビルドの時に埋め込まれるので、変えたらビルドし直す
3. **履歴による page_view を切る**: 管理 → データ ストリーム → ウェブ → 拡張計測機能の設定(歯車)→「ページビュー数」の詳細設定 →「ブラウザの履歴イベントに基づくページの変更」を外す。外さないと、画面の移動が二重に数えられる
4. 勧め: データ ストリームの「データの編集」で、URL の引数 `t`・`token`・`code` を伏せる。アプリの側で消しているが、Google が自分で送る事件の分の備えになる

### 2. 区分を開ける

`src/config/lib/webTracking.config.ts` に書く。何をどの値にするかは、そのサービスのプライバシーの方針で人が決める。

```ts
export default { measurement: "consent", ads: "consent" } satisfies WebTrackingOverride;
```

- `"consent"` にしたら同意の画面が要る(テンプレートは持たない)。つなぎ方は [src/lib/webTracking/README.md](../../../src/lib/webTracking/README.md)「同意バナー / CMP をつなぐ」

### 3. Google 広告(使う時だけ)

1. Google 広告の画面で Google タグの ID(`AW-`)を写し、`NEXT_PUBLIC_GOOGLE_ADS_ID` に入れる
2. コンバージョン アクションを作り、「イベント スニペット」の `send_to` の値(`AW-XXXXXXX/label`)を成果ごとの env に入れる
3. 区分 `ads` を開ける

### 4. 独自の事件をレポートで見る

1. 送る: `trackEvent("reservation_start", { plan: "basic" })`(`@/lib/webTracking`)
2. 事件の数は GA4 のレポートにそのまま出る。**引数(上の `plan`)は登録するまでレポートに出ない**: 管理 → カスタム定義 →「カスタム ディメンションを作成」→ 範囲「イベント」、イベント パラメータに引数の名前 `plan` を書く。数の値なら「カスタム指標」
3. 登録の前に送った分はレポートに出ない。使う引数は先に登録する

### 5. 独自の広告の成果を足す(予約の完了・資料請求など)

1. `src/config/lib/googleTag.config.ts` の `conversions` に名前と宛先を 1 行書く
2. 完了した所で `fire("<名前>")`(`useGoogleAdsConversion`)。[src/lib/googleTag/README.md](../../../src/lib/googleTag/README.md)「自分の広告の成果を足す」

## 人にしかできない場面

- login: Google アカウントでのログイン、プロパティの作成
- consent: GA4 のデータ処理の規約への同意
- 区分をどの値にするか(同意を求めるか)の判断

## 確かめ方

- `pnpm ops setup status` の「アクセス解析」の行に「Google タグ」が出る(ID の有無だけを見る。区分が開いているかは見ない)
- ブラウザの開発の道具の通信の記録を `collect` で絞る: 画面ごとに `en=page_view` が 1 回、`dl` が今の画面の URL。区分を閉じていれば `gtag/js` の読み込みも無い
- GA4 の「リアルタイム」に出る

## 落とし穴

- ID を入れたのに何も届かない: 区分が `"off"` のまま。または `"consent"` なのに同意がまだ出ていない
- page_view が 2 倍: 手順 1 の 3 を外していない、または GTM や Firebase の 2 本目が残っている
- 同意が後の画面で出ると、最初の画面の URL に在った広告のクリックの印(`gclid` など)と `utm_*` が Google へ渡らず、成果が広告に結び付かない事がある。広告を使うなら、最初の画面で同意を聞く。招待の印と、外のどこから来たか(参照元)は後からでも渡る
- URL に鍵(使い捨てのリンクの値など)を載せる画面を自分で足したら、`webTracking.config.ts` の `secretParams` にその引数の名前を足す(既定は `t`・`token`・`code`)。足さないと業者へ渡る
