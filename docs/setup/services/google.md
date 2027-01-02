# Google のログイン(OAuth)

## 仕組み

- lib authBackend の増設点 `connectionProviders` の項目 `google`(`src/lib/google`)。Google のアカウントでのサインイン・サインアップ(用途 login だけ、範囲 `openid email profile`)。身元の結び付け・利用者の作成・セッションはドメイン認証の流れ
- スイッチは無い: `GOOGLE_OAUTH_CLIENT_ID` と `GOOGLE_OAUTH_CLIENT_SECRET` が両方そろった時だけ項目が出る。どちらかが空なら開始・戻りの住所は 404、画面にボタンが出ない。セットアップの状況(pnpm ops setup status)は、認証の設定 connections で提供元 google の用途が 1 つでも開いていれば「要る」と出す(鍵がどこにも 1 つも無ければ「未使用」で案内だけ、一部だけなら未設定、どれも閉なら対象外)
- コールバックの URL = `APP_BASE_URL` + `/api/auth/connections/google/callback`(末尾の `/` は落とす)。開始と交換の両方で同じ式で作るので、`APP_BASE_URL` を先に決める(セットアップ定義の after: appBaseUrl)
- 流れ: `GET /api/auth/connections/google/start?use=login&redirect_after=<サイト内のパス>` → Google の同意の画面 → 戻り → コードを PKCE つきで交換し、ID トークンを Google の公開鍵で検証
- Google はアプリ内ブラウザ(LINE や X の中のブラウザ)でのログインを断るので、その中ではボタンを出さない
- 無料。同意の画面が「テスト中」の間は登録したテストユーザー(100 人まで)だけがログインできる(2026-11 時点の調べ)。テスト中のままでも、テストユーザーは登録 → ログアウト → 再ログインまで通る(2 回目からは同意の画面なしで戻る、2026-12 実地)

## 持ち帰る値

- `GOOGLE_OAUTH_CLIENT_ID` — 管理画面で写す(how: console)・秘密でない(secret: false)
- `GOOGLE_OAUTH_CLIENT_SECRET` — 管理画面で写す(how: console)・秘密(secret: true)

## 手順

1. Google Cloud Console にログインし、プロジェクトを選ぶか作る(Firebase や GCS と同じプロジェクトでよい)
2. 「Google Auth Platform」(旧「OAuth 同意画面」)を開く。左の Branding / Audience / Clients の 3 つで決める
   - Branding: アプリ名・サポートのメール(画面の選択肢 = ログインしているアカウントから選ぶ)・連絡先のメール
   - Audience: User type は External、公開の状態は Testing のまま。Test users にログインを試すアカウントを足す
3. Clients(または認証情報 https://console.cloud.google.com/apis/credentials)で OAuth クライアント ID を作る。種類は「ウェブ アプリケーション」(Web application)
4. 「承認済みのリダイレクト URI」に足す:
   - 本番: `https://<your-domain>/api/auth/connections/google/callback`
   - ローカル開発: `http://localhost:3000/api/auth/connections/google/callback`
5. 作成後に出るクライアント ID とシークレットを `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` として `.env.development` / `.env.production` に入れる。シークレットは作成のダイアログでしか全文を見られない(閉じた後は伏せ字): ダイアログの JSON のダウンロードか、その場で env に入れる
6. 誰でもログインできるようにする時は、同意の画面を「本番」に公開する

- API・CLI では作れない(gcloud の oauth-clients は別物): ブラウザで行う

## 人にしかできない場面

- login: Google Cloud Console へのログイン
- 同意の画面の公開(本番への切り替え)の判断と操作

## 確かめ方

- ログインの画面に Google のボタンが出るか(出ない = 値がそろっていない)
- `/api/auth/connections/google/start?use=login` を開いて Google の同意の画面に進むか(404 = 値がそろっていない)
- 同意の後に戻ってログインできるか(テスト中はテストユーザーのアカウントで)

## 落とし穴

- `redirect_uri_mismatch`: リダイレクト URI が `APP_BASE_URL` から作る値と 1 字でも違う(http / https、ポート、末尾)。`APP_BASE_URL` が見本の値のままでも起きる
- テスト中はテストユーザー以外ログインできない
- 開始から戻りまでの流れの cookie は 10 分で切れる。同意の画面を人に渡して 10 分を過ぎると戻りで `invalid_state` になる: 人の準備ができてから開始の住所を開く
- アプリ内ブラウザ(LINE・X の中)ではボタンが出ないのは仕様
