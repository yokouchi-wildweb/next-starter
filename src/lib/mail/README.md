# lib/mail

## Overview

メールの送信(Resend / SendGrid / SMTP)と、メールの見た目の部品(React Email)の入口 `@/lib/mail`(`send`・`MailSendError`・webhook・枠と部品・色の生成物 `MAIL_THEME_COLORS` と型)。

- 利用者へのメールは連絡の定義を messaging の送信の入口 `messagingService.sendMessage` / `sendMessageToMany` が送る(送信の記録 dispatch・配達の記録 delivery・配信停止)。`send()` を呼ぶのはメールの経路の項目(src/domains/core/messaging/plugs/messagingChannels/email)。書き方: src/lib/messaging/README.md

## Usage

### セットアップ(Resend)

1. [Resend](https://resend.com) でアカウントを作り、API キーを発行する（`RESEND_API_KEY`、.env.development / .env.production）
2. Resend のコンソールで送信元のドメインを足し、表示される DNS レコード（DKIM・SPF など）をドメインの DNS に足して「Verify」で認証する
3. 送信元のアドレスと名前は `src/config/lib/mail.config.ts` の `defaultFrom` / `defaultFromName`（上流は `@/business` の `mail` を写す。環境変数は API キー。使う実装は選択表 `backend-selection.json` の `mail`、Extension「プロバイダーの切り替え」）

SendGrid・SMTP を使う時の手順: [sendgrid](../../../docs/setup/services/sendgrid.md)・[smtp](../../../docs/setup/services/smtp.md)(選び方は Extension「プロバイダーの切り替え」)

届かないとき(Resend): コンソールでドメインが Verified か・迷惑メールのフォルダ・コンソールの Emails の誤りを見る。DNS の伝播は 24〜48 時間かかることがあり、直後は Verified と Pending を行き来する。

テスト送信: `pnpm ops mail test-send`（対話式。接続確認のメールか、連絡の一覧 messageRegistry のメールの欄を持つ連絡を見本の値で描いて送る。対話なし: `-- --to=<アドレス> --message=<連絡の鍵 | simple>`。送る口は通さない。送るのは `send()`: 実装は選択表、差出人は設定 `defaultFrom` / `defaultFromName`、lint mail-send-via-messaging の読める所）

### webhook を受ける

provider から届く事件（届いた・開かれた・跳ね返った…。Resend と SendGrid だけで、SMTP には無い）を検証し、共通の形 `MailWebhookEvent` に直す。受け口（route）・秘密の置き場（環境変数）・事件の保存は使う側が持つ。秘密 / 公開鍵は引数で渡す。

```ts
import {
  verifyResendWebhook,
  normalizeResendWebhook,
  verifySendGridWebhook,
  normalizeSendGridWebhook,
  MailWebhookVerifyError,
} from "@/lib/mail";

const rawBody = await request.text(); // 署名は生の本文で検証する

// Resend
const events = normalizeResendWebhook(
  verifyResendWebhook({ rawBody, headers: request.headers, secret: resendWebhookSecret }),
);

// SendGrid
const events = normalizeSendGridWebhook(
  verifySendGridWebhook({ rawBody, headers: request.headers, publicKey: sendgridPublicKey }),
);
```

### メールを組む(lib/mail/frame)

メールの見た目の共通の部品。テンプレートは部品を並べて組む。

```tsx
import { createMailParts } from "@/lib/mail";

const m = createMailParts(mailTheme); // 色を束ねた部品(theme を部品ごとに渡す形と同じ HTML)

<m.Frame preview="メールアドレスの確認">
  <m.Heading>メールアドレスの確認</m.Heading>
  <m.Paragraph>以下のボタンを押して、確認を完了してください。</m.Paragraph>
  <m.Button href={url}>メールアドレスを確認する</m.Button>
  <m.Paragraph>ボタンが押せない場合は、以下の URL をブラウザに貼り付けてください。</m.Paragraph>
  <m.Url href={url} />
  <m.Footer>このメールに心当たりがない場合は、無視してください。</m.Footer>
</m.Frame>

// 束ねない形: <MailFrame theme={mailTheme}> <MailHeading theme={mailTheme}>…</MailHeading> …
```

## API

### send()

```ts
import { send, MailSendError } from "@/lib/mail";

const { provider, providerMessageId } = await send({
  to: "user@example.com",
  subject: "件名",
  react: <SomeEmail />,
  headers: { "List-Unsubscribe": "<https://example.com/unsubscribe>" },
  idempotencyKey: deliveryId,
});
```

#### 本文の渡し方（react か html のどちらか片方）

- `react: ReactElement`: React Email の部品。provider の側で html に描く（Resend は SDK が、SendGrid と SMTP は実装が `@react-email/render` で描く）
- `html: string`（+ 任意の `text: string`）: 描き終えた本文。そのまま送り、もう一度描かない。呼び手が描いた結果を検査してから送るとき（メールの経路の項目は描いた html に React のフォールバックの印が無いか見てから、その html を渡す）
- 片方必須は型で表す（`SendMailOptions = SendMailReactOptions | SendMailHtmlOptions`、もう片方の欄は `never`）。`text` は html の時だけ。react の時の text は送らない（今までどおり）

```ts
await send({ to, subject, html, text }); // 描き終えた html を渡す
```

#### 戻り値

`{ provider, providerMessageId }`

- `provider`: 送ったプロバイダー（`"resend"` | `"sendgrid"` | `"smtp"`、フォークの実装はその名前）
- `providerMessageId`: プロバイダーの id。得られないときは `null`
  - Resend: 応答の `data.id`（webhook の事件の `email_id` と同じ）
  - SendGrid: 応答ヘッダ `X-Message-Id`。要求単位の id で、webhook の事件の `sg_message_id` はこれで始まる（同一ではない）
  - SMTP: サーバーの応答に id があればその id、無ければ付けた `Message-ID`

#### headers

追加のメールヘッダ。どの実装にもそのまま渡す（List-Unsubscribe など）。SendGrid は `x-sg-id`・`dkim-signature`・`subject` などを上書きできない。

#### tags

`tags?: Record<string, string>`（例 `{ delivery_id }`）。Resend は `tags: [{ name, value }]`、SendGrid は `customArgs` で渡し、webhook の事件の `tags` で読み戻す。SMTP は捨てる。名前と値は英数字・`_`・`-`（Resend の制約）。

#### idempotencyKey

送り直しで二重に送らないための鍵（配信の記録の id を渡す想定）。

- Resend: `Idempotency-Key` として渡す。24 時間保持。同じ鍵で同じ中身なら送り直さず同じ応答を返す。同じ鍵で中身が違えば 409 `invalid_idempotent_request`
- SendGrid・SMTP: 同じ仕組みが無いので捨てる(重複を防ぐのは送り直す側)

### 失敗の分類(MailSendError)

失敗は `MailSendError`（`Error` を継ぐ）で投げる。`message` は「メール送信に失敗しました（<provider>）: …」。

- `kind`
  - `transient`（一時）: 接続できなかった（ECONNREFUSED・ENOTFOUND など）・429・5xx・Resend の処理中の冪等の 409（`concurrent_idempotent_requests`）。時間を置いて送り直してよい
  - `permanent`（恒久）: 429 以外の 4xx（宛先不正・送信元不正・冪等の鍵の中身違いなど）・SDK が送信前に止めた入力の誤り。送り直しても通らない
  - `unknown`（受付不明）: 応答が得られず、受け付けられたか分からない（タイムアウト・接続の切断・Resend の fetch の失敗）。送り直すなら冪等の鍵を付ける
  - SMTP: サーバーの応答 4xx = `transient`・5xx = `permanent`、つなぐ・ログインの段で応答が無い = `transient`、送る段に入ってからの時間切れ・切断 = `unknown`
- `provider`: 失敗したプロバイダー
- `status`: HTTP 状態（応答が無いとき・SMTP は `null`。SMTP の応答の番号は `message` に入る）
- `cause`: プロバイダーの元の誤り

### mailBackendStatus

`mailBackendStatus: BackendStatus`(`@/lib/backends`)= `{ port: "mail", selected, isConfigured() }`。選択表が選んだ実装の名前と設定の揃い具合だけ(送れる adapter は出さない)。読み手は起動時の知らせ(生成物 `src/wiring/startup.ts`)と道具

### assertMailProviderMatches()

`assertMailProviderMatches(): void`。env `MAIL_PROVIDER` と選択表の食い違いの守り(読み方は Extension「プロバイダーの切り替え」)。食い違えば `MailProviderMismatchError`、無ければ何もしない。`send()` が送る前に呼ぶ。自分の送り方で送る道具(`pnpm ops mail test-send`)も送る前に呼ぶ

### 選択の誤り(送る前に投げる)

- `MailNotConfiguredError`: 選んだ実装の必須の env(`RESEND_API_KEY` / `SENDGRID_API_KEY` / `SMTP_HOST`・`SMTP_USER`・`SMTP_PASSWORD`)が無い(SMTP は `SMTP_PORT` が番号でない時も)。送る時に投げる。フォークの実装は足りない名前を 2 つ目の引数で渡す。未設定の共通の親 `BackendNotConfiguredError`(`@/lib/errors`)の子で `port` = `"mail"`、`implementation` = 実装の名前、`missing` = 足りない env の名前。文言は「<名前> が設定されていません。環境変数を確認してください。」
- `MailProviderMismatchError`(`Error` を継ぐ、`DomainError` でない): env `MAIL_PROVIDER` が在り、compat で読んだ実装(鍵でない値は compat の既定 `resend`)が選択表の選んだ実装と違う。`selected`(選んだ実装)・`fromEnv`(env の側を compat で読んだ実装)。文言は 2 つの実装の名前と直し方だけで env の値は載せない

### webhook の事件(MailWebhookEvent)

- 失敗は `MailWebhookVerifyError`（`reason` = `missing_header` | `bad_signature` | `stale_timestamp` | `bad_payload`）
- `MailWebhookEvent` = `{ provider, providerMessageId, providerEventId, type, address, occurredAt, raw }`
  - `providerMessageId` は送信時の `send()` の戻り値と同じ値（記録と結ぶ鍵）
  - `providerEventId` は重複の除外の鍵（provider は再試行で同じ事件を何度も送る）
  - `type` = `sent` | `delivered` | `deferred` | `bounced` | `complained` | `opened` | `clicked` | `dropped` | `unsubscribed` | `other`。元の種類名・クリックの URL などは `raw` から読む
  - `bounce` = `hard` | `soft`（`bounced` の時だけ）。Resend は `data.bounce.type` が `Permanent` なら hard（`Transient`・`Undetermined`・無しは soft）、SendGrid は bounce の `type` が `blocked` なら soft・ほかは hard。宛先の停止に入れるのは hard だけ（読み手 messaging）
  - `tags` = 送る時に `send()` の `tags` で付けた値（Resend の `data.tags`、SendGrid の事件の標準でない文字列の欄 = custom_args）

#### provider ごとの違い

- Resend
  - 署名: Svix（`svix-id`・`svix-timestamp`・`svix-signature`）。秘密は webhook の設定に出る `whsec_…`。timestamp は既定で前後 5 分まで許す（`toleranceSec`）
  - 本文: 1 本文 = 事件 1 件。`providerEventId` = `svix-id`、`providerMessageId` = `data.email_id`
  - 種類: `email.sent` → sent、`email.delivery_delayed` → deferred、`email.failed` / `email.suppressed` → dropped、メール以外の事件（contact.* など）→ other
  - SDK の `webhooks.verify` は Resend の client（API キー）を要するので使わず、node:crypto で検証する
- SendGrid（Event Webhook）
  - 署名: ECDSA（`X-Twilio-Email-Event-Webhook-Signature`・`-Timestamp`）。公開鍵は Signed Event Webhook を有効にすると出る値（base64 の DER。PEM も受ける）
  - 本文: 事件の配列。`providerEventId` = `sg_event_id`（無い事件は飛ばす）、`providerMessageId` = `sg_message_id` の「.」より前（= 送信時の `X-Message-Id`。非同期のバウンスでは無いことがある）
  - 種類: `processed` → sent、`blocked` → deferred（一時の拒否）、`spamreport` → complained、`unsubscribe` / `group_unsubscribe` → unsubscribed、`group_resubscribe` → other

#### 開封・クリック

どちらの provider も計測は provider 側の設定で入れる（Resend はドメインごとで既定は切、SendGrid はアカウントの Tracking の設定）。入れない限り `opened` / `clicked` は届かない。

### メールの枠の部品

- 部品
  - `MailFrame`: Html・Head・Preview・Body・Container。`theme`（色）・`preview`（受信一覧の下見の文）・`lang`（既定 ja）・`header`（`MailFrameHeader` = `logoSrc?`（絶対 URL）・`name?`。ロゴがあればロゴ、無ければ名前の文）・`footer`（`MailFrameFooter` = `text?`（共通の文、改行そのまま）・`unsubscribeUrl?`（配信停止のリンク））。値は呼び手が渡す（lib は事業の値を読まない）。省いた物は描かない
  - `MailHeading`（見出し）・`MailParagraph`（段落。`align`・`preWrap`）・`MailButton`（中央寄せのボタン。`tone` = primary | accent。ボタンの下に押せない時の文と URL を出す（D241）: 文は `urlGuide`、既定 `MAIL_BUTTON_URL_GUIDE`、`null` で出さない）・`MailUrl`（URL のリンク。children を省くと URL を出す）・`MailNote`（注記）・`MailFooter`（最後の注意書き）
  - `MailDivider`（区切り線）・`MailHeader`（ロゴ + 文。ロゴは絶対 URL）・`MailInfoBox`（ラベルと値の箱）・`MailImage`・`MailList`
- style の既定値は上流のテンプレート（auth のメール）の値。細かい違いは各部品の `style`（既定に重ねる）で合わせる
- 色: 枠と各部品の `theme`（`MailTheme`、src/styles の palette と同じ鍵）で渡す。部品ごとに渡す手間は `createMailParts(theme)` で省ける（下）。色の値は下の「色の生成物」の `MAIL_THEME_COLORS` を呼び手が渡す
- React の context を持たない理由: メールはサーバーで描き、`@/lib/mail` はサーバーの module（送る口 → メールの経路 → 描き方）から読まれる。lib に `createContext` を置くと Next の build が落ちる（frame.test.tsx が固定）
- react-email の `render` は描画の誤りを投げず、誤りの印（`server rendering errored`）だけの HTML を返す。部品の誤り（`theme` の渡し忘れなど）は空のメールになりうるので、`theme` は必須の props（型検査で止まる）

#### 色の生成物（生成区画 lib/mail/generated/）

- `src/lib/mail/generated/themeColors.ts`（`MAIL_THEME_COLORS`、`MailTheme` の鍵と同じ）は `pnpm generate styles` が書く生成物。入口 `@/lib/mail` から読める
- 生成元 = `src/styles/core/palette.css`（上流の既定）+ `src/styles/palette.css`（fork の上書き）の `:root` を後勝ちで合成し hex にする。必要な変数が欠ければ書き出す前に失敗する
- メールはダークモードもエリアも持たないので `.dark` / `[data-area]` は読まない。メールにも効かせたい色は `palette.css` の `:root` に書く
- build では作り直さない（色を変えた時は `pnpm generate styles`）。書き手 scripts/structure/styles/generate-mail-colors.ts、所有の規則は src/styles/README.md
- 鍵: primary・primaryForeground・secondary・secondaryForeground・muted・mutedForeground・accent・accentForeground・destructive・background・foreground・border（それぞれ `--<名前>` の CSS 変数）

## Extension

### プロバイダーの切り替え

根の選択表 `backend-selection.json` の口 `mail` で選ぶ(`pnpm workflow backend-selection set mail <名前>`、Tier1 の版は `resend`)。実装は選ぶ点 `mail` の項目 `plugs/mail/<名前>.ts`(字面の `declaration` と本体 `adapter`)、`send()` は生成物 `extensions/mail.ts` が re-export する選んだ 1 つの `adapter` だけを呼ぶ(選ばない実装の SDK は読まない)。`none`(使わない)は選べない。

- `resend`: `RESEND_API_KEY` が要る
- `sendgrid`: `SENDGRID_API_KEY` が要る
- `smtp`: `SMTP_HOST`・`SMTP_USER`・`SMTP_PASSWORD` が要る。`SMTP_PORT` は任意(無ければ 587)
  - 暗号化は必須: 465 は最初から TLS、ほかの port は STARTTLS。応じないサーバーには何も送らずに止まる
  - 1 通 = 1 接続(使い回した接続は関数が止まる間に死に、受付不明の失敗を増やすため)。大量の一斉送信には遅い
  - webhook の事件・冪等の鍵・タグは無い。env `MAIL_PROVIDER` は消す(下の compat が `smtp` を読めない)

起動時の知らせ: 公開の入口が口の状態 `mailBackendStatus`(`{ port: "mail", selected, isConfigured }`、型 `BackendStatus`。送れる adapter は出さない)を出し、生成物 `src/wiring/startup.ts` の起動時の一覧の行(`pnpm generate extensions` が選ぶ点から書く)がそれを読んで、起動ごとに選んだ実装の鍵の揃い具合を 1 行出す(名前だけ、`src/lib/backends/README.md`「起動時の知らせ」)。道具(`pnpm ops mail test-send`)も選んだ名前を `mailBackendStatus.selected` で読む。

env `MAIL_PROVIDER` は食い違いの守りだけ: 在れば選ぶ点の compat(`sendgrid` / `resend`)で実装の名前にし、鍵でない値は既定の `resend` と読み(以前と同じ)、選んだ実装と違えば送る前に `MailProviderMismatchError`(本番の build の `pnpm check extensions` も同じ写しで止める)。無ければ見ない。選択表を作る時(`fill`)はこの compat で今の設定を読む(`fill` は鍵でない値ではその口を書かずに止まる)。

送信元は `from` / `fromName` で渡す。省略時は設定の `defaultFrom` / `defaultFromName`（既定 `config.ts`、上書き `src/config/lib/mail.config.ts` = `@lib-config/mail`。上流の上書きは `@/business` の `mail` を写す）。返信先は `replyTo`（Reply-To、省略 = 付けない。Resend は `replyTo`、SendGrid は `replyTo` で渡す）。

### 自分の実装を足す

- 自分の lib の `plugs/mail/<名前>.ts` に `declaration` と `adapter`(型 `MailAdapter` は `@/lib/mail/points`)を置き、選択表で選ぶ。`MailProvider` は上流の名前の補完が効く任意の字なので、結果の `provider` と `MailSendError` に自分の名前を書ける
- 契約 `mailContract`(`@/lib/mail/node`)を自分のテストから流す: 渡した物が 1 通だけ届くか、失敗が 3 つの分類で返るかを見る。流す側は `MailContractSubject`(実装 + 届いた物の読み方 `received`・失敗の起こし方 `failNext`・`reset`・`reactBody`)を渡す。例: `contract.test.ts`

### テストで送らない

`createFakeMail()`(`@/lib/mail/node`)の `adapter` を `setMailAdapterOverride`(`@/lib/mail`)に渡すと、`send()` がそれで送る。終わったら `null` で戻す。

```ts
const fake = createFakeMail();
setMailAdapterOverride(fake.adapter);
fake.failNext("transient"); // 次の 1 回だけ失敗させる
// … fake.sent = send() が実装へ渡した物(古い順)
setMailAdapterOverride(null);
```

### 枠の差し替え

- fork は全メールの枠を `frame/MailFrame.replace.tsx` で丸ごと替え、1 行スイッチ `frame/MailFrame.tsx` の向け先を替える(同じ export: `MAIL_FONT_FAMILY`・`MailFrame`・`MailFrameProps`。差し替えた枠も props の `header`・`footer` を描く: 描かないと配信停止のリンクが消える)

### セットアップ定義

- 外部サービスのセットアップ定義(lib setup の増設点 `setupServices`): `plugs/setupServices/` の `resend.ts`・`sendgrid.ts`・`smtp.ts`。字面だけ、一覧は生成物 `src/wiring/setup.ts`

## Verification

- `pnpm test src/lib/mail/send.test.ts`(外部通信なし。SDK を偽物に差し替え、選択の生成物を本物の項目の片方へ向けて両方の経路・食い違いの止め・鍵の欠けを確かめる)
- `src/lib/mail/contract.test.ts`(契約を Resend・SendGrid・SMTP・偽物・上流に無い名前の実装に流す。差し替え口も見る)
- `src/lib/mail/smtp/createSmtpAdapter.test.ts`(手元の SMTP サーバー `smtp/testServer.ts` と本当に話す: 暗号化の必須・段ごとの失敗の分類・資格を誤りに出さない)。465 の道はテストが無い
- テスト送信: `pnpm ops mail test-send`(Usage「セットアップ」)
