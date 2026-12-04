# OIDC の ID トークンの検証

## Overview

- OIDC の提供元が出した ID トークンを、提供元の公開鍵の一覧(リモートの JWKS)で検証する汎用ライブラリ。ドメインを知らない(依存は npm の `jose` だけ)
- 読み手はログインの方法の項目(増設点 connectionProviders の OIDC の項目・auth の流れ)。何を受け、何で断るか(状態・文言)は呼び手が決める: この lib は事実(中身か、拒んだ理由か、届かないか)だけを返す
- 入口は `./server` だけ(サーバーで鍵の一覧を取りに行く)

## Usage

```ts
import { OidcJwksUnreachableError, OidcTokenRejectedError, verifyIdToken } from "@/lib/oidcVerify/server";

const { sub, email, emailVerified, authTime, claims } = await verifyIdToken(idToken, {
  issuer: "https://accounts.google.com", // 期待する iss
  audience: clientId, // 提供元に登録したクライアント ID
  jwksUri: "https://www.googleapis.com/oauth2/v3/certs", // openid-configuration の jwks_uri
  nonce, // 認可の要求で送った nonce(省略 = 見ない)
  // clockTolerance: 60, // 許す時計のずれ(秒)
  // maxAgeSeconds: 600, // auth_time の古さの上限(秒、渡せば auth_time が要る)
});
```

- 拒んだ: `OidcTokenRejectedError`(`reason` = `signature` | `issuer` | `audience` | `expired` | `nonce` | `claims` | `malformed`)。普通は 401 に写す
- 届かない: `OidcJwksUnreachableError`(時間切れ・200 以外・JSON でない・通信の誤り)。トークンの良し悪しは分からないので、普通は 503 / 502 に写す

## API

- `verifyIdToken(token, { issuer, audience, jwksUri, nonce?, clockTolerance?, maxAgeSeconds? })`(`issuer` は文字列か並び。並びはどれか 1 つと同じなら通す: Google の `https://accounts.google.com` / `accounts.google.com`) → `{ sub, email: string | null, emailVerified: boolean, authTime: number | null, claims }`
- `emailVerified` は `email_verified` が真偽の `true` の時だけ `true`(文字列の `"true"` は `false`)
- `claims` = 検証したクレームの全部(提供元ごとの欄は呼び手が読む)

## Internals

- 確かめる物: 署名(非対称の方式 RS / PS / ES / EdDSA だけ。`none` と共有鍵の HS は受けない)・`iss`・`aud`・`exp` / `nbf` / `iat`(`clockTolerance`、既定 60 秒)・`sub`(必須)・`nonce`(渡した時、トークンに無ければ拒む)・`auth_time`(`maxAgeSeconds` を渡した時)
- 鍵の一覧: `jose` の `createRemoteJWKSet` を URI ごとに 1 つ作ってモジュールの中で覚える。作るだけでは取りに行かず、最初の検証の時に取る。鍵は `jose` が覚え(既定 10 分)、知らない `kid` の時だけ間を空けて(既定 30 秒)取り直す。取りに行く時間切れは既定 5 秒
- `jose` の誤りの写し: 期限切れ → `expired`、クレームの誤りは `iss` → `issuer`・`aud` → `audience`・ほか → `claims`、署名・合う鍵が無い・許さない方式 → `signature`、形の崩れ → `malformed`、それ以外(鍵の一覧を取る所の誤り)→ 届かない

## Verification

- `pnpm test src/lib/oidcVerify/verifyIdToken.test.ts`(手元で作った鍵の組と `createLocalJWKSet`。通信しない)
