# X のログイン(OAuth 2.0)

## 仕組み

- lib authBackend の増設点 `connectionProviders` の項目 `x`(`src/lib/x`)。X の OAuth 2.0(PKCE)で直接つなぐ(Firebase の Twitter 認証は使わない)
- 用途は 2 つ: `login`(サインイン・サインアップ、範囲 `users.read tweet.read users.email`)と `api`(ログイン中の利用者の X の API、範囲 `tweet.read tweet.write users.read offline.access`)。X は ID トークンを持たないので、交換したトークンで `GET /2/users/me` を読み、その `id` を身元にする
- スイッチは無い: `X_OAUTH2_CLIENT_ID` と `X_OAUTH2_CLIENT_SECRET` が両方そろった時だけ項目が出る。どちらかが空ならボタンが出ず、開始・戻りの住所は 404。セットアップの状況(pnpm ops setup status)は、認証の設定 connections で提供元 x の用途が 1 つでも開いていれば「要る」と出す(用途 api は機能 X API 連携が開いた時だけ。鍵がどこにも 1 つも無ければ「未使用」で案内だけ、一部だけなら未設定、どれも閉なら対象外)
- コールバックの URL = `APP_BASE_URL` + `/api/auth/connections/x/callback`。開始と交換の両方で同じ式で作るので、`APP_BASE_URL` を先に決める(セットアップ定義の after: appBaseUrl)
- 用途 api でつなぐと X の鍵を DB に暗号にして保存する: 鍵は `ENCRYPTION_KEY`(セットアップ定義 encryption)
- 料金: X の API は従量課金(pay-per-use)だけで無料の枠は無い。クレジットを前払いし、残高が尽きると呼び出しが止まる。OAuth の認可・交換そのものの料金は書かれていない(2026-11 時点の調べ、要確認)

## 持ち帰る値

- `X_OAUTH2_CLIENT_ID` — 管理画面で写す(how: console)・秘密でない(secret: false)
- `X_OAUTH2_CLIENT_SECRET` — 管理画面で写す(how: console)・秘密(secret: true)

## 手順

1. X Developer Portal(https://developer.x.com/en/portal/dashboard)にログインし、開発者アカウントを作る
2. プロジェクトとアプリを作る
3. アプリの「User authentication settings」→「Set up」で設定する:
   - App permissions: 用途 api で投稿するなら `Read and write`、ログインだけなら `Read`(要確認)
   - Request email from users: オン(ログインは X の確かめたメールを求める)。オンにするには Terms of service と Privacy policy の URL が要る
   - Type of App: `Web App, Automated App or Bot`
   - Callback URI: `https://<your-domain>/api/auth/connections/x/callback`(ローカル開発: `http://localhost:3000/api/auth/connections/x/callback`)
   - Website URL: アプリの URL
4. 保存すると出る OAuth 2.0 の Client ID と Client Secret を `X_OAUTH2_CLIENT_ID` / `X_OAUTH2_CLIENT_SECRET` として `.env.development` / `.env.production` に入れる
5. API を呼ぶならクレジットを買う(初回のカード登録と購入でクレジットがもらえる、要確認)

- `X_API_KEY` / `X_API_SECRET` / `X_ACCESS_TOKEN` / `X_ACCESS_SECRET`(OAuth 1.0a)はメディアのアップロード・公式アカウントの投稿の時だけ。ログインには要らない(`src/lib/x/README.md`)

## 人にしかできない場面

- login: X Developer Portal へのログイン・開発者アカウントの作成
- identity: 開発者アカウントの登録の時の確認
- 支払い: API を呼ぶ時のカード登録とクレジットの購入

## 確かめ方

- ログインの画面に X のボタンが出るか(出ない = 値がそろっていない)
- `/api/auth/connections/x/start?use=login` を開いて X の認可の画面に進むか(404 = 値がそろっていない)
- 認可の後に戻ってログインできるか

## 落とし穴

- Request email from users がオフだとメールが返らず、X での新規登録は進まない(`email_required`)
- コールバックの URL が `APP_BASE_URL` から作る値と違うと認可の画面で断られる
- 古い Firebase の Twitter 認証の API キー(Consumer Key)はログインに使わない。OAuth 2.0 の Client ID / Secret を入れる
- クレジットが尽きると X の API の呼び出しが止まる
