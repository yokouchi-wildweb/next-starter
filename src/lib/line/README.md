# LINE連携ライブラリ

## Overview

- 既存アカウントに LINE userId を紐付け、Push通知・Bot応答・LIFF などの LINE 機能をサービスに統合するための基盤ライブラリ
- LINE でログインする道・通知の用途でつなぐ道(連携)はどちらも auth のつながりの流れ 1 本: lib authBackend の増設点 `connectionProviders` の項目 `line`(`plugs/connectionProviders/line.ts`、入口 `lineConnectionProvider`、Usage「LINE の提供元の項目」)× 用途 `login` / `notify`。流れ・身元・許可・セッションはドメイン認証
- LINE の userId は auth の身元の行(`auth_identities` の issuer + subject)だけが持つ。ほかのドメインは auth の公開の読み口で読む(通知の宛先 = `listNotifyRecipients`)
- 使う時・直す時の決まりは札 .claude/rules/items/lib/line.md にある。この README は使い方と仕組み

```
ユーザー（ログイン済み）
  ↓ 「LINE と連携する」リンク(1 つのつながりで LINE の開いた用途を全部頼む)
GET /api/auth/connections/line/start?redirect_after=/mypage
  ↓ リダイレクト
LINE 認証画面（プロフィール許可 + 友だち追加の bot_prompt）
  ↓ ユーザーが許可
GET /api/auth/connections/line/callback?code=xxx&state=yyy
  ↓ state 照合 → code→token 交換 → ID トークン検証(HS256 + チャネルシークレット) → 友だちの状態を読む → auth が身元・許可 notify を保存
リダイレクト → /mypage(失敗は ?connection_error=<code>)
```

## Usage

### LINE Developers Console

1. [LINE Developers](https://developers.line.biz/) でプロバイダーを作成
2. 同一プロバイダー配下に以下の2チャネルを作成:
   - **LINE Login チャネル** — OAuth + LIFF アプリ登録用
   - **Messaging API チャネル** — Push通知・Webhook・リッチメニュー用
3. Console 上で2つのチャネルをリンク設定（`bot_prompt` 機能に必要）
4. LINE Login チャネルの「コールバックURL」に `https://<your-domain>/api/auth/connections/line/callback` を登録(ログイン・通知の用途とも。前のログインの道のコールバックURLは使われないので外してよい)
5. Messaging API チャネルの「Webhook URL」に `https://<your-domain>/api/webhook/line` を登録(auth の汎用の受け口 `/api/webhook/[provider]` の line。`LINE_MESSAGING_CHANNEL_SECRET` と `LINE_PROVIDER_ID` が揃わないと 404)
6. 通知設定の LINE の欄の［友だち追加・ブロック解除］を出すなら、LINE Official Account Manager の「友だち追加ガイド」(ホーム → 友だちを増やす)にある公式アカウントの URL(`https://line.me/R/ti/p/@<ベーシック ID>`)を `src/config/lib/line.config.ts` の `friendAddUrl` にリテラルで書く(秘密ではない。無ければ案内の文だけ)

### 環境変数

```env
# どれも src/config/lib/line.config.ts(@lib-config/line)が呼んだ時に読む。lib の中では env を読まない
# LINE Login チャネル（OAuth + LIFF。LINE ログインの項目も同じチャネル）
LINE_LOGIN_CHANNEL_ID=your_channel_id
LINE_LOGIN_CHANNEL_SECRET=your_channel_secret

# LINE Messaging API チャネル（Push通知・Webhook）
LINE_MESSAGING_CHANNEL_ACCESS_TOKEN=your_long_lived_token
LINE_MESSAGING_CHANNEL_SECRET=your_channel_secret

# LINE の提供者（プロバイダー）の ID（LINE ログインの項目・webhook の身元の発行元の範囲）
LINE_PROVIDER_ID=your_provider_id

# LIFF アプリID（LINE内ブラウザ用、任意）
LIFF_ID=your_liff_id
```

### LINE の提供元の項目(connectionProviders の項目 line)

LINE のアカウントでサインイン・サインアップする道(用途 login)と、ログイン中の利用者に LINE の通知をつなぐ道(用途 notify)。項目は提供元と話して身元を返すだけで、身元の結び付け・許可・利用者の作成・セッションはドメイン認証の流れ(`src/domains/core/auth/README.md` Usage「外部の提供元のつながり」)。

- ルート: `GET /api/auth/connections/line/start?redirect_after=<サイト内のパス>`(URL は auth の `connectionStartUrl("line", { redirectAfter })`)→ LINE の認可の画面 → `GET /api/auth/connections/line/callback`。つながりは提供元ごとに 1 つ: 開いた用途(login・notify)を 1 回の許可で頼む(範囲は和、notify が開いていれば `bot_prompt`)
- LINE Developers Console: LINE Login チャネルの「コールバックURL」は `https://<your-domain>/api/auth/connections/line/callback` だけ。メールを受けるならチャネルにメールアドレスの取得の権限を申請する(無ければ `email` は返らない)
- 設定: `src/config/lib/line.config.ts` の `loginChannelId` / `loginChannelSecret` / `providerId`(上流の版は `LINE_LOGIN_CHANNEL_ID` / `LINE_LOGIN_CHANNEL_SECRET` / `LINE_PROVIDER_ID` を呼んだ時に読む関数)。どれかが空なら項目は出ない(`isConfigured` が false → 開始・戻りは 404、画面にボタンが出ない)
- 宣言: 証し `oidc`・用途 `login` と `notify`・鍵の枠なし(通知は公式アカウントから送る)・LINE の中のブラウザで使える(`inAppBrowserUsable` true)
- 開始: 認可の URL に用途の範囲(login = `openid profile email`、notify = `openid profile` + 友だち追加の `bot_prompt`、既定 `aggressive`、作り手の `botPrompt` で変える)・`state`・`nonce`・PKCE(`code_challenge`、`code_challenge_method=S256`)。値は流れが作る
- 確かめる: 認可コードを `code_verifier` とチャネルシークレットつきでトークンに交換し、ID トークンをチャネルシークレット(HS256)で検証する(`src/lib/oidcVerify` の `verifyIdTokenWithSecret`: iss `LINE_TOKEN_ISSUER` = `https://access.line.me`・aud = チャネル ID・nonce・exp / iat)。ウェブの認可コードのフローの ID トークンは HS256 + チャネルシークレットで、ES256 + JWKS は SDK・LIFF・ネイティブの物(ここでは拒む)。交換の失敗の原因は状態と LINE の誤りのコードだけ(本文・送った値は載せない)
- 身元: `issuer` = `lineIssuer()` = `https://access.line.me#provider=<提供者の ID>`(LINE の `sub` は提供者ごとに違うので範囲を字面に入れる、D97 D106)・`subject` = `sub`・`email`(権限がある時だけ)・`emailVerified` = いつも false(LINE は `email_verified` を出さない)・`displayName` = `name`・`authTime` = `auth_time`、無ければ `iat`。`received` = `{ name }`(画像は取らない)、`keys` = `[]`
- 友だちの状態(用途 notify の時だけ): 交換したアクセストークンで `GET https://api.line.me/friendship/v1/status` を読み、`received` に `LINE_FRIEND_RECEIVED_KEY`(`"line:friend"`、真偽)を足す。読めなければ足さない。messaging の用途 notify の項目がこれで許可の `provider_state` の `{ friend, changedAt }` を初めに置く
- 誤り: 交換の 4xx・ID トークンが通らない・`id_token` の無い応答 = `AuthCredentialRejectedError`(元は `cause`)、交換の 5xx・公開鍵に届かない = そのまま投げる
- webhook(出来事の通知、作り手の `messaging` を渡した時だけ。差す物は設定の `messagingChannelSecret` を渡す): ログインのチャネルとは別の設定で、Messaging API チャネルの秘密と提供者の ID が揃えば受ける(`webhook.isConfigured`、通知だけ使う fork もログインのチャネル無しで受けられる)
  - `verify`: `x-line-signature` を本文の HMAC-SHA256(base64)と照らす(`verifySignatureWith`)
  - `decode`: 本文の `events` を 1 つずつ出来事に(`decodeWebhookBody`): `kind` = イベントの `type`(follow・unfollow・message・join …)・`eventId` = `webhookEventId`・`occurredAt` = `timestamp`・`subject` = `source.userId`(無ければ null: グループ・トークルームへの参加など)・`issuer` = `lineIssuer()`・`payload` = LINE のイベントそのまま
- 作り手 `createLineConnectionProvider({ channel, endpoints?, botPrompt? })`(入口 `.`、窓口を差し替えてテストする)。発行元の関数 `lineIssuer()`(未設定は null)と純粋な `lineIssuerOf(提供者の ID)`(項目の身元の字面)。ID トークンの iss は `LINE_TOKEN_ISSUER`

### LINE の通知をつなぐ(用途 notify)

最小実装はリンク 1 つ。`redirect_after` でつないだ後の戻り先を指定する(ログイン中の利用者だけ。セッションが無いと 401)。

```tsx
// マイページ等に設置(リンクは棚の Link)
import { Link } from "@/components/Navigation/Link";
import { connectionStartUrl } from "@/domains/core/auth/services/client/connectionStartUrl";

<Link href={connectionStartUrl("line", { redirectAfter: "/mypage" })}>LINE と連携する</Link>
```

- 成功は `redirect_after` へそのまま戻る。失敗は戻り先に `?connection_error=<code>`(`held_by_other`・`limit_reached` ほか。一覧は auth README Usage「外部の提供元のつながり」)
- つないだ時の処理(許可の `provider_state` に友だちの状態)は messaging の用途の項目 `src/domains/core/messaging/plugs/connectionUses/notify.ts`

### LINE の通知を外す

- LINE の連携の解除 `DELETE /api/me/connections/line`(本人だけ、LINE の用途を全部外す。最後のログインの方法なら 409)。画面はマイページの連携サービスの画面 `/mypage/connections` が出す
- 鍵・許可・身元の後片付けは auth の `removeConnection`(auth README Usage「外部の提供元のつながり」解除)

### Push通知を送る

利用者へのメッセージは messaging の送り口(`sendMessage`、LINE のチャネル)を通すのが決まり(CLAUDE.md PROHIBITED)。下は自前で直に送る時の宛先の引き方。

```ts
import { listNotifyRecipients } from "@/domains/core/auth/services/server/connectionReads";
import { lineConnectionProvider, pushMessage, textMessage } from "@/lib/line";

// 通知の許可(用途 notify)が生きている身元。subject = LINE の userId
const [recipient] = await listNotifyRecipients([userId], lineConnectionProvider);
if (recipient) {
  await pushMessage(recipient.subject, [
    textMessage("当選おめでとうございます！S賞を獲得しました🎉"),
  ]);
}
```

- `listNotifyRecipients(userIds, provider)` → `[{ userId, subject, providerState }]`(許可の無い利用者は入らない)。`providerState.friend === false`(友だちでない・ブロック)の人は送っても届かないので messaging の LINE のチャネルは飛ばす(分からない = 送る)

### 失敗の型と再試行の鍵（X-Line-Retry-Key）

- 送信の失敗は `LineApiError`（`status`: HTTP の状態、応答なしは `null` / `retryable`: 429・5xx・応答なし = `true`、他の 4xx = `false` / `body`: LINE の誤りの本文）。`message` は前と同じ文（`LINE Messaging API エラー: <status> <body>`）。push・reply・multicast・broadcast とも同じ
- `pushMessage(to, messages, { retryKey })` で `X-Line-Retry-Key` を付ける。鍵は UUID の形が要るので `lineRetryKey(呼び手の鍵)` で作る（固定の名前空間の UUID v5。同じ鍵 → 同じ UUID）。呼び手の鍵は送り直しの間で変わらない値（例: 配達の id）
- 鍵を付けた push の 409（同じ鍵の要求を LINE が受付済み）は成功として、その応答の本文（`sentMessages`）を返す。鍵の無い 409 は `LineApiError`
- LINE が鍵を覚えるのは 24 時間（過ぎると同じ鍵でも新しい送信になる）。鍵があれば応答なしの失敗も送り直して二重にならない

```ts
import { lineRetryKey, LineApiError, pushMessage, textMessage } from "@/lib/line";

try {
  await pushMessage(lineUserId, [textMessage("お知らせ")], { retryKey: lineRetryKey(deliveryId) });
} catch (error) {
  if (error instanceof LineApiError && error.retryable) {
    // 時間を置いて同じ鍵で送り直す
  }
}
```

```ts
import { listNotifyRecipients } from "@/domains/core/auth/services/server/connectionReads";
import { lineConnectionProvider, multicast, textMessage } from "@/lib/line";

// 複数ユーザーへ一斉送信（500件超は自動バッチ分割）。userIds は呼び手が絞った利用者の束
const recipients = await listNotifyRecipients(userIds, lineConnectionProvider);
const lineUserIds = recipients.filter((r) => r.providerState?.friend !== false).map((r) => r.subject);
await multicast(lineUserIds, [
  textMessage("新しいガチャマシンが公開されました！"),
]);
```

```ts
import { broadcast, textMessage } from "@/lib/line";

// 全友だちへ一斉送信
await broadcast([textMessage("キャンペーン開催中！")]);
```

### Webhook イベント処理

受け口は auth の汎用の受け口 `POST /api/webhook/[provider]`(LINE は `/api/webhook/line`)。イベントごとの処理は auth の増設点 `connectionEvents` の項目 `<ドメイン>/plugs/connectionEvents/<名前>.ts` に置き、`pnpm generate extensions` する(書き方・取引・失敗の扱い: `src/domains/core/auth/README.md`「提供元の出来事」)。上流の項目は auth の `lineFriendStatus`(follow・unfollow → 通知の許可の友だちの状態)。

```ts
// <ドメイン>/plugs/connectionEvents/lineFollowReply.ts
import type { ConnectionEventHandler } from "@/domains/core/auth/types";
import type { LineFollowEvent } from "@/lib/line";

export const item: ConnectionEventHandler = {
  provider: "line",
  kinds: ["follow"],
  async handle(ctx, tx) {
    const event = ctx.event.payload as LineFollowEvent;
    // 返信など外への副作用は送り箱(enqueueOutbox(tx, …))に積む(取引が巻き戻ると後で流し直されるため、ここで直に送らない)
  },
};
```

### Flex メッセージ（リッチなカード型通知）

```ts
import { pushMessage } from "@/lib/line";
import type { LineFlexMessage } from "@/lib/line";

const flexMsg: LineFlexMessage = {
  type: "flex",
  altText: "当選通知",
  contents: {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        { type: "text", text: "🎉 S賞当選！", weight: "bold", size: "xl" },
        { type: "text", text: "限定フィギュア", size: "md", color: "#666666" },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "button",
          action: { type: "uri", label: "詳細を見る", uri: "https://example.com/mypage" },
          style: "primary",
        },
      ],
    },
  },
};

await pushMessage(recipient.subject, [flexMsg]); // recipient = listNotifyRecipients の結果の 1 つ
```

## API

### ルート

LINE の route はこのライブラリに無い。どれも auth の汎用の route の line:

#### GET /api/auth/connections/line/start・GET /api/auth/connections/line/callback

- つながりの流れ(`use` = `login` | `notify`、`redirect_after` = サイト内のパス)。戻りは LINE から(直接呼び出さない)。詳しくは auth README Usage「外部の提供元のつながり」
- 友だち追加のモード(`aggressive` / `normal` / `none`)はクエリではなく作り手の `botPrompt`(既定 `aggressive`)

#### DELETE /api/me/connections/line

- 本人の LINE の連携を解く = 用途を全部外す(auth の `removeConnection`)

#### POST /api/webhook/line

LINE Platform からの Webhook 受信(auth の汎用の受け口 `/api/webhook/[provider]` の line)。LINE の項目の webhook が `x-line-signature` の HMAC-SHA256 を確かめ、出来事に解く。受け取りの記録・処理の項目・後で流し直すのは auth。

### LINE の userId を読む(auth の公開の読み口)

- 入口 `@/domains/core/auth/services/server/connections`。提供元は項目そのもの(`lineConnectionProvider`)で渡す
- `listNotifyRecipients(userIds, provider)` → `{ userId, subject, providerState }[]`: 用途 notify の許可が生きている身元。`subject` = LINE の userId、`providerState` = `{ friend, changedAt }`(友だちの状態。無ければ null)
- `readInfos(userIds, provider)`: 届いた情報(LINE は `name`)

### ライブラリ公開API

```ts
import {
  // 提供元の項目(つながりの流れが使う)
  lineConnectionProvider,   // 設定済みの connectionProviders の項目 line
  LINE_FRIEND_RECEIVED_KEY, // "line:friend"(用途 notify の received の友だちの状態)

  // Messaging（戻り値で送信結果を取得可能）
  pushMessage,
  replyMessage,
  multicast,    // 500件超は自動バッチ分割
  broadcast,
  textMessage,
  lineRetryKey,  // X-Line-Retry-Key の UUID を呼び手の鍵から作る
  LineApiError,  // 送信の失敗（status・retryable・body）
  isRetryableLineStatus, // 状態が送り直してよい物か（429・5xx・応答なし）

  // Webhook(受け口は auth の /api/webhook/[provider]。LINE の項目の webhook が使う)
  verifySignature,      // 設定の Messaging の秘密(messagingChannelSecret)で照らす
  verifySignatureWith,  // 秘密を渡して照らす
  decodeWebhookBody,    // 本文 → 提供元の出来事(ConnectionEvent)の並び

  // チャネルの値(設定 src/config/lib/line.config.ts から読む。ログイン・Messaging は未設定なら投げる)
  getLineLoginConfig,
  getLineMessagingConfig,
  getLineMessagingChannelSecret, // string | undefined(未設定は undefined)
  getLiffId,     // string | undefined（LIFF未使用時は undefined）
  getLineFriendAddUrl, // string | undefined(公式アカウントの友だち追加の URL、未設定は undefined)

  // 定数
  LINE_MULTICAST_MAX_RECIPIENTS, // multicast の 1 回の上限（500）
} from "@/lib/line";
```

- 型: メッセージ(`LineMessage`・`LineTextMessage`・`LineFlexMessage` ほか)・Webhook の事象(`LineWebhookEvent` ほか)・応答・`PushMessageOptions`

## Extension

- 設定の上書きは `src/config/lib/line.config.ts`(@lib-config/line)の 1 ファイル。キーと既定は `config.ts`。`friendAddUrl` のほかのキーは `() => string | undefined` の関数で、呼んだ時に読む(空・undefined = 未設定)
  - `loginChannelId` / `loginChannelSecret`: LINE Login のチャネル(上流の版: `LINE_LOGIN_CHANNEL_ID` / `LINE_LOGIN_CHANNEL_SECRET`)
  - `providerId`: LINE の提供者の ID(上流の版: `LINE_PROVIDER_ID`)。無ければ LINE の項目は出ない
  - `messagingChannelAccessToken` / `messagingChannelSecret`: Messaging API のチャネル(上流の版: `LINE_MESSAGING_CHANNEL_ACCESS_TOKEN` / `LINE_MESSAGING_CHANNEL_SECRET`)。トークンが無ければ送ると投げる、秘密が無ければ webhook は受けない
  - `liffId`: LIFF アプリの ID(任意、上流の版: `LIFF_ID`)
  - `friendAddUrl`: 公式アカウントの友だち追加の URL(任意、秘密ではないので関数でなく値 `string | undefined`。上流の版は `undefined`)。messaging の LINE の送信チャンネルが `unreachable.href` に使う(友だちでない・ブロックの人の［友だち追加・ブロック解除］)
- lib の中では env を読まない(読み口 `channels.ts` は設定だけを読む)
- 外部サービスのセットアップ定義(lib setup の増設点 `setupServices`): `plugs/setupServices/line.ts`。字面だけ、一覧は生成物 `src/wiring/setup.ts`

## Internals

- **id_token 署名検証(項目 line、ログイン・通知)**: チャネルシークレット(HS256)で手元で検証する(`src/lib/oidcVerify` の共有鍵の入口。ウェブのフローの LINE の署名がこの方式)。nonce を照らすため(Verify API は nonce を照らさず、認証時刻も返さない)
- **CSRF 対策**: つながりの流れは auth の state cookie(提供元ごと)で照らす(auth README Usage「外部の提供元のつながり」)
- **Webhook 署名検証**: LINE の項目の webhook が HMAC-SHA256 で x-line-signature ヘッダーを検証(通らなければ受け口は 401、記録も処理もしない)

- LINE Login チャネルと Messaging API チャネルは**同一プロバイダー配下**でリンクが必要（`bot_prompt` 機能の前提条件）
- LINE の userId(身元の subject)は Messaging API の Push 送信に必要。友だち追加だけではサービスのアカウントと紐付かない(用途 notify でつなぐ)
- Push メッセージは月間の無料枠あり（プランにより異なる）。大量送信時は LINE の料金プランを確認
- LIFF（LINE内ブラウザ）を使う場合は、LINE Login チャネルの LIFF タブでアプリを追加登録する

## Verification

- `pnpm test src/lib/line`(Messaging・Webhook・LINE ログインの項目)
- LINE の提供元の項目だけ: `pnpm test src/lib/line/connectionProvider/createLineConnectionProvider.test.ts`(手元の HTTP サーバーがトークンの窓口を出し、ID トークンは HS256 + チャネルシークレットで作る。ES256 のトークンは拒む)
