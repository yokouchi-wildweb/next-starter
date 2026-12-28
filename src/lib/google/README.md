# src/lib/google — Google の提供元の項目

## Overview

- lib authBackend の増設点 `connectionProviders` の Google の項目 `google`(`plugs/connectionProviders/google.ts`)と、その作り手。Google のアカウントでログインする道(D102・D106)
- 項目は提供元と話して身元を返すだけで DB を持たない。身元の結び付け・利用者の作成・セッションはドメイン認証の流れ(`src/domains/core/auth/README.md`)
- 閉じた lib(入口 `.`)。依存: `authBackend`(項目の型・誤り)・`oidcVerify`(ID トークンの検証)・`defineConfig`(設定)。`@/domains` も `@/config` も読まない

## Usage

- ルート: `GET /api/auth/connections/google/start?redirect_after=<サイト内のパス>`(URL は auth の `connectionStartUrl`) → Google の同意の画面 → `GET /api/auth/connections/google/callback`
- Google Cloud Console: OAuth クライアント(ウェブ アプリケーション)の「承認済みのリダイレクト URI」に `https://<your-domain>/api/auth/connections/google/callback` を足す
- 設定: `src/config/lib/google.config.ts` の `oauthClientId` / `oauthClientSecret`(既定は `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` を呼んだ時に読む関数)。どちらかが空なら項目は出ない(`isConfigured` が false → 開始・戻りは 404、画面にボタンが出ない)

## API

- 宣言: 証し `oidc`・用途 `login` だけ(範囲 `openid email profile`)・鍵の枠なし・取り消しなし・アプリ内ブラウザでは使えない(`inAppBrowserUsable` false: Google は埋め込みのブラウザでのログインを断る、D64 (2))
- 開始: 認可の URL(`https://accounts.google.com/o/oauth2/v2/auth`)に `client_id`・`redirect_uri`・範囲・`state`・`nonce`・PKCE(`code_challenge`、`code_challenge_method=S256`)
- 確かめる: 認可コードを `code_verifier` と秘密つきでトークンに交換し(`https://oauth2.googleapis.com/token`)、ID トークンを Google の公開鍵(`https://www.googleapis.com/oauth2/v3/certs`)で検証する(`@/lib/oidcVerify`: iss は `https://accounts.google.com` か `accounts.google.com`・aud = クライアント ID・nonce・exp)
- 身元: `issuer` = `GOOGLE_ISSUER`(`https://accounts.google.com`。トークンの iss の書き方に依らずそろえる。02-4 の埋め戻しが Firebase の providerData の rawId で作る Google の身元と同じ字面)・`subject` = `sub`・`email`・`emailVerified` = `email_verified`・`displayName` = `name`・`authTime` = `auth_time`、無ければ `iat`・`received` = `{ name }`(画像は取らない)・`keys` = `[]`
- 誤り: 交換の 4xx・ID トークンが通らない・`id_token` の無い応答 = `AuthCredentialRejectedError`(元は `cause`)、交換の 5xx・公開鍵に届かない = そのまま投げる
- 作り手 `createGoogleConnectionProvider({ client, endpoints? })`(入口 `.`、窓口を差し替えてテストする)・定数 `GOOGLE_ISSUER`・`GOOGLE_CONNECTION_ENDPOINTS`、設定の型 `GoogleConfig` / `GoogleOverride`

## Extension

- 外部サービスのセットアップ定義(lib setup の増設点 `setupServices`): `plugs/setupServices/google.ts`。字面だけ、一覧は生成物 `src/wiring/setup.ts`

## Verification

- `pnpm test src/lib/google/connectionProvider/createGoogleConnectionProvider.test.ts`(宣言・認可の URL・交換の断りと障害・設定)。ID トークンの検証は `src/lib/oidcVerify` と LINE の項目の検査が持つ

## Related

- 増設点と項目の形: `src/lib/authBackend/README.md`「提供元の項目の増設点 connectionProviders」
- 同じ形の項目: `src/lib/line`(LINE)、`src/lib/x`(X、証し oauth2)
