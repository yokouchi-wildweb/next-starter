# アプリの公開 URL(APP_BASE_URL)

セットアップ定義 `appBaseUrl`(`src/lib/url/plugs/setupServices/appBaseUrl.ts`、常に出る)の手順。アプリが外に見せる自分のオリジン(メールのリンク・決済の戻り先・外部ログインの戻り先)を env に置く。

## 仕組み

- 自分のオリジンは `getAppBaseUrl()`(`@/lib/url`)だけが決める。順番:
  1. `APP_BASE_URL`(あれば最優先)
  2. Vercel の preview(`VERCEL_ENV=preview`)なら Vercel が渡す `VERCEL_URL`(`https://` を付ける)
  3. 設定の `baseUrl`(`src/config/lib/url.config.ts`。上流は事業の素性の url `src/business/business.ts` を写す)
- 値が見本の `https://example.com` のままなら投げる。URL の形でなくても投げる。末尾の `/` は落とす
- リクエストのヘッダ(Host・X-Forwarded-Host)からは決して作らない(ヘッダの差し替えで決済の戻り先を盗まれないため)
- 外部サービスは無い

## 持ち帰る値

- `APP_BASE_URL` — 手元で作る(how: generated)・秘密でない(secret: false)
  - 本番(`.env.production`)は印 `optionalIn`・`publicUrlIn`: 無くても `pnpm ops setup status` は足りないとせず「無ければ VERCEL_URL → 設定の baseUrl に落ちる」の注意を出す。localhost などの手元の URL が入っていると 足りない(手元の URL)、値が無く事業の素性の url も見本のまま(か値が見本のまま)なら 足りない(見本の値のまま)

## 手順

1. 開発: `pnpm ops setup env` が `.env.development` に `http://localhost:3000` を書く(`.env.example` の値。ポートを変えたら合わせる)
   - ngrok などで外から開く時は、その URL(`https://xxxxxxxx.ngrok-free.app`)に書き換える
2. 本番: 人が正式な URL(独自ドメイン、例 `https://app.example.jp`)を書く。ホスティング側の環境変数に置く(Vercel なら `pnpm ops vercel env-add APP_BASE_URL production`)。手順 4 の url が正式な URL なら置かなくても動く
   - どこにも決まっていない(`APP_BASE_URL` が無いか手元・見本の URL で、手順 4 の url も見本)と、`pnpm live` は出す前に止まる。ここか手順 4 のどちらか 1 つを決めれば通る
3. preview: 何も置かない(`VERCEL_URL` で動く)。決まった staging があればその環境に `APP_BASE_URL` を置く
4. 事業の素性の url(`src/business/business.ts`)も正式な URL にしておく(`APP_BASE_URL` が無い時の最後の頼り)

## 人にしかできない場面

なし(本番の URL を決めるのは人。独自ドメインの DNS はホスティング側の手順)

## 確かめ方

- `pnpm ops setup status` の `appBaseUrl` の行: 開発が 済、本番が 済(値が公開の URL)か 済 + 注意(値なし = 落ち先で動く)。本番が 足りない APP_BASE_URL(手元の URL)か(見本の値のまま)なら手順 2 で直す(見本の値のままは手順 4 でも直る)

- 本番のサイトから届くメールのリンク(配信停止・パスワード再設定など)が正式な URL を指す
- 外部ログインの戻り先(各提供元の管理画面に登録した callback)と `APP_BASE_URL` のオリジンが一致する

## 落とし穴

- 前の `pnpm ops setup env` は `.env.production` にも `http://localhost:3000` を写し、`pnpm live` がそれを Vercel に足していた(今は写さず、送らない)。その頃に公開したリポは、Vercel の本番の `APP_BASE_URL` が localhost のままだと本番のメールのリンクが localhost になる。Vercel の画面で値を見て直す(道具は名前しか読まない)
- `APP_BASE_URL` を置かず事業の素性の url も見本のままだと、メールのリンクや OAuth の戻り先を作る所で投げる(`pnpm ops setup status` が本番の 足りない APP_BASE_URL(見本の値のまま)で知らせ、`pnpm live` は出す前に止まる)
- preview に本番の `APP_BASE_URL` を置くと、preview から本番の住所へリンクが飛ぶ(preview の環境には置かない)
- 外部ログインの callback は提供元に登録した URL と完全一致が要る。URL を変えたら各提供元の登録も直す([google](google.md)・[line](line.md)・[x](x.md))
