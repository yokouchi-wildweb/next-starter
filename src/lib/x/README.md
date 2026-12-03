# X (Twitter) API ライブラリ

## Overview

- `twitter-api-v2` をベースに、X API の認証・投稿・メディアアップロード・Webhook 検証を 1 つの形で提供する基盤ライブラリ。入口 `@/lib/x`
- `twitter-api-v2` は TypeScript 完全対応なので全 API を再ラップせず、認証・設定管理をプロジェクトの形に揃えつつ、クライアントから `twitter-api-v2` の全機能にそのまま届くようにしている
- X 連携は 3 層(LINE 連携と同じ形):

| レイヤー | パス | 役割 |
|---------|------|------|
| ライブラリ | `src/lib/x/` | API ラッパー + 提供元の項目 `x`(入口 `xConnectionProvider`、本ファイル) |
| ドメイン | `src/domains/core/auth/` | つながりの流れ・身元(X のユーザー ID)・暗号にした鍵・情報 |
| ドメイン | `src/domains/core/userXProfile/` | X の API の用途 `api` の置き場(表なし。`userXProfileService.getValidClient`) |
| ルート | `src/app/api/auth/connections/[provider]/`・`src/app/api/me/connections/` | つなぐ(start / callback)・外す(auth の汎用の route の x) |

## Usage

### セットアップ: X Developer Portal

1. [X Developer Portal](https://developer.x.com/) にアクセスし、Developer アカウントを作成
2. 「Projects & Apps」→「+ Create Project」でプロジェクトを作成
3. プロジェクト内で「+ Add App」でアプリを作成
4. アプリの「Settings」→「User authentication settings」→「Set up」で以下を設定:
   - **App permissions**: `Read and write`（投稿に必要）
   - **Type of App**: `Web App, Automated App or Bot`
   - **Callback URI**: `https://<your-domain>/api/auth/connections/x/callback`（ローカル開発: `http://localhost:3000/api/auth/connections/x/callback`）
   - **Website URL**: アプリの URL
5. 保存すると **Client ID** と **Client Secret** が表示される → `X_OAUTH2_CLIENT_ID` / `X_OAUTH2_CLIENT_SECRET`
6. 「Keys and tokens」タブで以下を生成（メディアアップロード・公式アカウント投稿に必要な場合のみ）:
   - **API Key and Secret** → `X_API_KEY` / `X_API_SECRET`
   - **Access Token and Secret** → `X_ACCESS_TOKEN` / `X_ACCESS_SECRET`（Permissions を `Read and Write` に設定してから生成すること）

### セットアップ: 環境変数

```env
# OAuth 2.0 PKCE（ユーザー認証フロー）
# Developer Portal → App → Keys and tokens → OAuth 2.0 Client ID and Client Secret
X_OAUTH2_CLIENT_ID=
X_OAUTH2_CLIENT_SECRET=

# OAuth 1.0a（メディアアップロード・アプリ公式アカウント投稿に必要な場合のみ）
# Developer Portal → App → Keys and tokens → Consumer Keys / Authentication Tokens
X_API_KEY=
X_API_SECRET=
X_ACCESS_TOKEN=
X_ACCESS_SECRET=

# トークン暗号化キー（AES-256-GCM、64文字の hex）
# 以下のいずれかで生成:
#   import { generateEncryptionKey } from "@/lib/crypto";
#   generateEncryptionKey();
# または:
#   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
ENCRYPTION_KEY=
```

### セットアップ: テーブル

- つなぐのに表は要らない(身元・鍵・情報は auth の表 `auth_identities`・`auth_provider_keys`・`auth_provider_infos`)
- `user_x_profiles` は 02-10 で消えるまで宣言だけ(読み書きする物は無い)。API「user_x_profiles」

### ツイートを投稿する

```ts
import { createXUserClient, postTweet } from "@/lib/x";

const client = createXUserClient();
const result = await postTweet(client, "Hello from our app!");
console.log("投稿成功:", result.id);
```

### メディア付きツイート

```ts
import { createXUserClient, uploadMedia, postTweetWithMedia } from "@/lib/x";

const client = createXUserClient();

// 画像をアップロード（代替テキスト付き）
const mediaId = await uploadMedia(client, "/path/to/image.png", {
  altText: "商品の画像",
});

// メディア付きで投稿
await postTweetWithMedia(client, "新商品が入荷しました！", [mediaId]);
```

### Buffer からのメディアアップロード

```ts
import { createXUserClient, uploadMediaFromBuffer, postTweetWithMedia } from "@/lib/x";

const client = createXUserClient();

// 動的に生成した画像を投稿
const imageBuffer = await generateOgImage(data);
const mediaId = await uploadMediaFromBuffer(client, imageBuffer, "image/png");
await postTweetWithMedia(client, "本日の結果", [mediaId]);
```

### リプライ・引用ツイート

```ts
import { createXUserClient, postTweet, buildReplyOptions, buildQuoteOptions } from "@/lib/x";

const client = createXUserClient();

// リプライ
await postTweet(client, "ありがとうございます！", {
  ...buildReplyOptions("1234567890"),
});

// 引用ツイート
await postTweet(client, "こちらの記事がおすすめです", {
  ...buildQuoteOptions("1234567890"),
});

// 投票付きツイート
await postTweet(client, "好きな色は？", {
  poll: { options: ["赤", "青", "緑"], durationMinutes: 60 },
});
```

### ツイートの削除

```ts
import { createXUserClient, deleteTweet } from "@/lib/x";

const client = createXUserClient();
await deleteTweet(client, "1234567890");
```

### OAuth 2.0 PKCE（ユーザー認証フロー）

ユーザーに X アカウントでの認証を求め、そのユーザーとして操作する場合に使用。自前の流れを組む時の道具(上流の route は使わない。ログイン・用途 api は auth のつながりの流れ: 下の「X の提供元の項目」)。

```ts
// --- 認可URL生成（ログインボタン押下時） ---
import { buildXAuthorizationUrl, X_SCOPES } from "@/lib/x";

const { url, codeVerifier, state } = buildXAuthorizationUrl(
  "https://example.com/<自前の戻りの route>",
  [X_SCOPES.TWEET_READ, X_SCOPES.TWEET_WRITE, X_SCOPES.USERS_READ, X_SCOPES.OFFLINE_ACCESS],
);

// state と codeVerifier を Cookie/セッションに保存してからリダイレクト
```

```ts
// --- コールバック処理 ---
import { exchangeXCodeForToken } from "@/lib/x";

const { client, accessToken, refreshToken, expiresIn } = await exchangeXCodeForToken(
  code,           // クエリパラメータから取得
  codeVerifier,   // Cookie/セッションから復元
  "https://example.com/<自前の戻りの route>",
);

// client はそのユーザーとして認証済み
// accessToken, refreshToken を DB に保存
```

```ts
// --- トークンのリフレッシュ ---
import { refreshXToken } from "@/lib/x";

const { client, accessToken, refreshToken: newRefreshToken } = await refreshXToken(savedRefreshToken);
// 新しいトークンで DB を更新
```

```ts
// --- トークンの失効（ログアウト時など） ---
import { revokeXToken } from "@/lib/x";

await revokeXToken(savedAccessToken);
```

### X の提供元の項目(connectionProviders の項目 x)

lib authBackend の増設点 `connectionProviders` の X の項目 `x`(`plugs/connectionProviders/x.ts`、D106)。X のアカウントでログインする道と、API の用途でつなぐ道。項目は提供元と話して身元・鍵を返すだけで DB を持たない(身元・許可・暗号にした鍵の書き込みはドメイン認証)。

- 宣言: 証し `oauth2`(X は ID トークンを持たない: サーバーでコードを交換し、`GET /2/users/me` の `id` を subject に)・用途 `login`(`users.read tweet.read`)と `api`(`tweet.read tweet.write users.read offline.access`)・鍵の枠 `oauth2`(api の用途だけ鍵を返す)・取り消し `revoke`(`POST /2/oauth2/revoke`、アクセスとリフレッシュを順に)・アプリ内ブラウザで使える
- 発行元 `X_ISSUER` = `https://x.com`(項目が宣言する変わらない字面。ドメイン認証の発行元の読み替え・02-4 の埋め戻しも同じ定数を読む)
- 身元: `email` は null・`authTime` は null(強さが分からない)・`received` = `{ name, preferred_username }`(画像は取らない)・`grantedScopes` = 応答の `scope`
- 開始: 認可の URL(`https://x.com/i/oauth2/authorize`)に呼び手の `state` と PKCE(`code_challenge`、S256)。nonce は使わない
- 誤り: 交換・利用者の API の 4xx・`access_token` や `id` の無い応答 = `AuthCredentialRejectedError`(元は `cause`)、5xx・届かない = そのまま投げる
- 設定: `src/config/lib/x.config.ts` の `oauthClientId` / `oauthClientSecret`(既定は `X_OAUTH2_CLIENT_ID` / `X_OAUTH2_CLIENT_SECRET` を呼んだ時に読む関数)。どちらかが空なら項目は出ない。X Developer Portal のコールバック URL に `https://<your-domain>/api/auth/connections/x/callback` を足す
- 作り手 `createXConnectionProvider({ client, endpoints? })`(入口 `.`、窓口を差し替えてテストする)。検査 `pnpm test src/lib/x/connectionProvider/createXConnectionProvider.test.ts`

### X 連携ボタン（ダウンストリームでの最小実装）

auth のつながりの流れで用途 `api` をつなぐ(ログイン中の利用者だけ。userXProfile の機能が開いている時)。`redirect_after` でつないだ後の戻り先を指定する。

```tsx
// マイページ等に設置(リンクは棚の Link。next/link や生の a は使わない)
import { Link } from "@/components/Navigation/Link";

<Link href="/api/auth/connections/x/start?use=api&redirect_after=/mypage">X と連携する</Link>
```

- 成功は `redirect_after` へそのまま戻る。失敗は戻り先に `?connection_error=<code>`(`held_by_other`・`limit_reached` ほか。一覧は `src/domains/core/auth/README.md` Usage「外部の提供元のつながり」)

### X 連携解除

- `DELETE /api/me/connections/x/api`(本人だけ)。画面はマイページのつないでいるアカウントの画面 `/mypage/connections` が出す
- 鍵は auth が使えない印を付け、送り箱 `auth.revokeProviderKey` で X の側を取り消してから消す

### ユーザーとして投稿する(推奨: userXProfileService)

```ts
import { userXProfileService } from "@/domains/core/userXProfile/services/server/userXProfileService";
import { postTweet } from "@/lib/x";

// ユーザーの代わりに投稿（鍵の取り直しと書き戻しは auth の useKey）
const { client, account } = await userXProfileService.getValidClient(userId);
await postTweet(client, "当選おめでとうございます！🎉");
// account = { userId, xUserId, username, name }
```

- 用途 `api` でつないでいない = 400『X 連携されていません』

### OAuth 2.0 保存済みトークンからクライアント生成

DBに保存したアクセストークンから「そのユーザーとして」操作するクライアントをワンライナーで生成。

```ts
import { createXOAuth2UserClient, postTweet } from "@/lib/x";

// DBから取得したトークンでクライアント生成
const client = createXOAuth2UserClient(user.xAccessToken);
await postTweet(client, "ユーザーとして投稿！");
```

### トークン自動リフレッシュ

- userXProfile の道(`getValidClient`)はこれを使わない: auth の `useKey` が期限(60 秒の余裕)を見て X の項目の refresh で取り直し、暗号にして書き戻す
- `getOrRefreshXClient` は自分でトークンを持つ呼び手のための道具: アクセストークンの有効期限(通常 2 時間)を確かめ、期限切れ前なら自動リフレッシュしてクライアントを返す。トークン更新時はコールバックで保存し直す

```ts
import { getOrRefreshXClient, postTweet } from "@/lib/x";

const { client, refreshed, tokens } = await getOrRefreshXClient({
  tokens: {
    accessToken,
    refreshToken,
    expiresAt,  // Unix timestamp(ミリ秒)
  },
  // トークンが更新された場合に保存し直す(呼び手の保存先へ)
  onTokenRefreshed: async (newTokens) => {
    await saveMyTokens(newTokens);
  },
  // 期限の何秒前にリフレッシュするか(既定: 300 秒 = 5 分)
  refreshMarginSeconds: 300,
});

await postTweet(client, "当選おめでとうございます！");
```

### エラーハンドリング

X API のエラーを分類し、リトライ可能かどうかを判別できる。

```ts
import {
  postTweet,
  toXApiError,
  isXRateLimited,
  isXTokenExpired,
  isXRetryable,
} from "@/lib/x";

try {
  await postTweet(client, text);
} catch (err) {
  const xError = toXApiError(err);

  switch (xError.code) {
    case "rate_limited":
      // xError.retryAfter 秒後にリトライ可能
      console.log(`レート制限: ${xError.retryAfter}秒後にリトライ`);
      break;
    case "token_expired":
      // トークンをリフレッシュして再試行
      break;
    case "suspended":
      // アカウント凍結 — ユーザーに通知
      break;
    case "duplicate":
      // 同一内容の重複投稿
      break;
    case "forbidden":
    case "not_found":
    case "unknown":
      // その他のエラー
      break;
  }

  // または簡易判別ヘルパーで
  if (isXRateLimited(err)) { /* ... */ }
  if (isXTokenExpired(err)) { /* ... */ }
  if (isXRetryable(err)) { /* リトライ可能 */ }
}
```

### マルチアカウント対応

各関数にカスタム認証情報を渡すことで、複数アカウントを操作可能。

```ts
import { createXUserClient, postTweet } from "@/lib/x";

// アカウントAで投稿
const clientA = createXUserClient({
  accessToken: accountA.accessToken,
  accessSecret: accountA.accessSecret,
});
await postTweet(clientA, "アカウントAからの投稿");

// アカウントBで投稿
const clientB = createXUserClient({
  accessToken: accountB.accessToken,
  accessSecret: accountB.accessSecret,
});
await postTweet(clientB, "アカウントBからの投稿");
```

### twitter-api-v2 の全APIを直接使用

ヘルパーでカバーしていない操作は、クライアントから `twitter-api-v2` の API を直接呼び出せる。

```ts
import { createXUserClient } from "@/lib/x";

const client = createXUserClient();

// タイムライン取得
const timeline = await client.v2.userTimeline(userId);

// ユーザー検索
const user = await client.v2.userByUsername("username");

// いいね
await client.v2.like(myUserId, tweetId);

// フォロー
await client.v2.follow(myUserId, targetUserId);

// ブックマーク
await client.v2.bookmark(tweetId);

// リスト操作
const list = await client.v2.createList({ name: "Tech", private: true });

// ストリーム（フィルター）
const stream = await client.v2.searchStream();
stream.on("data", (tweet) => console.log(tweet));
```

利用可能な全メソッドは [twitter-api-v2 ドキュメント](https://github.com/PLhery/node-twitter-api-v2) を参照。

### Webhook（Account Activity API）

```ts
// src/app/api/webhook/x/route.ts(例)。HTTP の export は Factory の呼び出しだけ(src/lib/routeFactory/README.md)
// --- CRC チャレンジ応答（GET） ---
import { handleCrcChallenge } from "@/lib/x";
import { createApiRoute } from "@/wiring/apiRoute";

export const GET = createApiRoute(
  { operation: "GET /api/webhook/x", operationType: "read", access: "public", user: "skip" },
  async (req) => {
    const crcToken = req.nextUrl.searchParams.get("crc_token");
    if (!crcToken) {
      return Response.json({ error: "crc_token is required" }, { status: 400 });
    }
    return handleCrcChallenge(crcToken);
  },
);
```

```ts
// --- Webhook イベント受信（POST） ---
import { parseXWebhookRequest } from "@/lib/x";
import type { XTweetCreateEvent, XFollowEvent, XDirectMessageEvent } from "@/lib/x";

export const POST = createApiRoute(
  { operation: "POST /api/webhook/x", operationType: "write", access: "public", user: "skip" },
  async (req) => {
    const event = await parseXWebhookRequest(req);

    if ("tweet_create_events" in event) {
      const tweetEvent = event as XTweetCreateEvent;
      for (const tweet of tweetEvent.tweet_create_events) {
        console.log(`新しいツイート: ${tweet.text} by @${tweet.user.screen_name}`);
      }
    }

    if ("follow_events" in event) {
      const followEvent = event as XFollowEvent;
      for (const follow of followEvent.follow_events) {
        console.log(`${follow.type}: @${follow.source.screen_name} → @${follow.target.screen_name}`);
      }
    }

    if ("direct_message_events" in event) {
      const dmEvent = event as XDirectMessageEvent;
      for (const dm of dmEvent.direct_message_events) {
        console.log(`DM: ${dm.message_create.message_data.text}`);
      }
    }

    return { ok: true };
  },
);
```

## API

### 公開の関数と定数

```ts
import {
  // クライアント生成
  createXClient,           // カスタム設定からクライアント生成
  createXUserClient,       // 環境変数から OAuth 1.0a ユーザークライアント
  createXAppClient,        // 環境変数から App-only クライアント
  createXOAuth2Client,     // 環境変数から OAuth 2.0 クライアント
  createXOAuth2UserClient, // 保存済みトークンからクライアント生成
  getReadWriteClient,      // readWrite 権限クライアント取得
  getReadOnlyClient,       // readOnly 権限クライアント取得

  // OAuth 2.0 PKCE
  buildXAuthorizationUrl,  // 認可URL生成
  exchangeXCodeForToken,   // コード→トークン交換
  refreshXToken,           // トークンリフレッシュ
  revokeXToken,            // トークン失効
  getOrRefreshXClient,     // 期限チェック + 自動リフレッシュ

  // ツイート操作
  postTweet,               // ツイート投稿
  postTweetWithMedia,      // メディア付き投稿
  deleteTweet,             // ツイート削除
  buildReplyOptions,       // リプライオプション構築
  buildQuoteOptions,       // 引用オプション構築

  // メディア
  uploadMedia,             // ファイルパス/Buffer/FileHandle からアップロード
  uploadMediaFromBuffer,   // Buffer からアップロード（MIMEタイプ必須）
  uploadMediaBatch,        // 複数ファイル並列アップロード

  // エラー
  XApiError,               // エラークラス
  toXApiError,             // 任意のエラーを XApiError に変換
  isXApiError,             // XApiError かどうか判定
  isXRateLimited,          // レート制限エラー判定
  isXTokenExpired,         // トークン期限切れ判定
  isXSuspended,            // アカウント凍結判定
  isXRetryable,            // リトライ可能判定

  // Webhook
  verifyXWebhookSignature, // 署名検証（タイミングセーフ）
  handleCrcChallenge,      // CRC チャレンジ応答
  parseXWebhookRequest,    // 署名検証 + ボディパース

  // 設定
  getXAppConfig,           // アプリ認証情報
  getXUserConfig,          // ユーザー認証情報
  getXOAuthConfig,         // OAuth 2.0 認証情報

  // 定数
  X_SCOPES,                // OAuth 2.0 スコープ一覧
  X_MAX_TWEET_LENGTH,      // 280
  X_MAX_IMAGES_PER_TWEET,  // 4
} from "@/lib/x";
```

- 提供元の項目: `xConnectionProvider`(設定済みの connectionProviders の項目 x。auth の公開の読み口に渡す)
- 利用者として操作するサーバーのサービス: `@/domains/core/userXProfile/services/server/userXProfileService`(詳しくは `src/domains/core/userXProfile/README.md` API)

| メソッド | 説明 |
|---------|------|
| `getValidClient(userId)` | `{ client, account }`。鍵は auth の `useKey`(期限切れは取り直し + 書き戻し済み)。用途 api でつないでいない = 400 |
| `updateTokens(userId, { accessToken, refreshToken?, expiresAt })` | 呼び手が取り直した鍵を `useKey` の `save` で書き戻す(`expiresAt` = ミリ秒・Date・null) |
| `findByUserId(userId)` | `XAccount \| null`(X の身元が無ければ null) |
| `findByXUserId(xUserId)` | `XAccount \| null`(持ち主が居なければ null) |

- `XAccount` = `{ userId, xUserId(身元の subject), username(情報 preferred_username、null あり), name(情報 name) }`

### エラーコード

| コード | 意味 | リトライ可能 |
|-------|------|-------------|
| `rate_limited` | レート制限（429） | Yes（retryAfter 秒後） |
| `token_expired` | トークン期限切れ/無効（401） | No（リフレッシュ必要） |
| `forbidden` | アクセス拒否（403） | No |
| `suspended` | アカウント凍結（403） | No |
| `duplicate` | 重複投稿 | No |
| `not_found` | リソース未検出（404） | No |
| `unknown` | その他（5xx等） | 5xx の場合 Yes |

### API ルート

X の route はこのライブラリに無い。どれも auth の汎用の route の x:

| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/auth/connections/x/start?use=<login \| api>&redirect_after=<パス>` | つながりの流れの開始(auth README Usage「外部の提供元のつながり」) |
| GET | `/api/auth/connections/x/callback` | X からの戻り（直接呼び出さない） |
| DELETE | `/api/me/connections/x/api` | 本人の用途 api を外す(鍵は送り箱で取り消し) |

### user_x_profiles

- 02-10 で消えるまで宣言だけ(`registered: false`: サービス・汎用 API なし)。読み書きする物は無い。旧の列の形:

```
user_x_profiles
├── id (uuid, PK)
├── user_id (uuid, FK → users, unique)     ← 1:1
├── x_user_id (text, unique)               ← X のユーザーID
├── username (text, nullable)              ← @スクリーンネーム
├── display_name (text, nullable)
├── access_token_encrypted (text)          ← AES-256-GCM 暗号化
├── refresh_token_encrypted (text)         ← AES-256-GCM 暗号化
├── token_expires_at (timestamp)           ← 期限管理
├── scopes (text[], nullable)              ← 認可スコープ
├── created_at / updated_at
```

## Internals

### セキュリティ

- **トークン暗号化**: 用途 api の鍵は auth が暗号にして `auth_provider_keys` に保存する(`src/lib/crypto/` の AES-256-GCM、`v1:iv:tag:ciphertext`)
- **Webhook 署名検証**: HMAC-SHA256 + タイミングセーフ比較（`timingSafeEqual`）で検証
- **OAuth 2.0 PKCE**: code_verifier による認可コード横取り攻撃の防止
- **CSRF 対策**: つながりの流れの state(auth の提供元ごとの cookie で照らす)
- **連携解除時の revoke**: 外す道・退会で、auth が鍵に使えない印を付け、送り箱 `auth.revokeProviderKey` で X の項目の `revoke`(`POST /2/oauth2/revoke`)を呼んでから消す

### 制約

- メディアアップロード（`uploadMedia`）は **OAuth 1.0a 認証が必要**（v1.1 エンドポイントを使用）
- OAuth 2.0 で取得したクライアントではメディアアップロードは不可
- Free Tier は 2026年2月以降 Pay-Per-Use への移行が進んでおり、投稿上限が500件/月に制限
- `twitter-api-v2` のレート制限ハンドリングが必要な場合は `@twitter-api-v2/plugin-rate-limit` の導入を検討

## Related

- トークン暗号化: `src/lib/crypto/`
- つながりの流れ・鍵・身元: `src/domains/core/auth/README.md`
- X の API の用途: `src/domains/core/userXProfile/README.md`
- `twitter-api-v2`: https://github.com/PLhery/node-twitter-api-v2
- API 料金(2026 年 2 月〜、変わりうる外部の情報):

| プラン | 月額 | 投稿上限 | 備考 |
|-------|------|---------|------|
| Free | $0 | 500件/月 | 読み取りほぼ不可、実質廃止方向 |
| Pay-Per-Use | 従量 | — | 投稿 $0.010/件、読み取り $0.005/件 |
| Basic | $200 | — | 一般的な開発用途 |
| Pro | $5,000 | — | 大規模利用 |
