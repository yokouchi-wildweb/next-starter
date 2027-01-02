# sms

## Overview

- 1 つの番号へ SMS を 1 通送る。送り手の型 `SmsSender` と、Twilio の実装、テスト用の fake
- 呼び手は 2 つ: 電話番号の確認(lib phoneVerificationBackend の実装 twilio)とお知らせの SMS(messaging の送信チャンネル `sms`)
- 何のための文かは知らない。文・宛先の国・回数の上限・結果が分からない時の扱いは呼び手が決める
- サーバーだけで使う(鍵を持つ)。入口は `./server` と、テスト用の `./node`
- 使う時の決まりは札 .claude/rules/items/lib/sms.md にある

## Usage

```ts
import { createTwilioSmsSender } from "@/lib/sms/server";

const sender = createTwilioSmsSender(); // 読み込みの時に作ってよい(鍵は送る時に読む)

const result = await sender.send({ to: "+819012345678", body: "予約の 1 時間前です。", validForSeconds: 3600 });
switch (result.outcome) {
  case "accepted": break; // 業者が受け付けた(届いたかは分からない)
  case "unknown": break;  // 受け付けたか分からない。送り直すと 2 通届くことがある
  case "refused": break;  // 届かない。result.reason で分ける
}
```

テスト:

```ts
import { createFakeSmsSender } from "@/lib/sms/node";

const sender = createFakeSmsSender();
sender.answerWith({ outcome: "unknown", reason: "timeout" });
// sender.sent = 送った文の一覧
```

## API

- `SmsSender` = `{ isConfigured(), send({ to, body, validForSeconds }) }`
  - `isConfigured()` → `{ configured: true }` | `{ configured: false, missing: <env の名前>[] }`。投げない・通信しない
  - `send` → `SmsOutcome`。鍵が無い時だけ `SmsNotConfiguredError`(lib errors の `BackendNotConfiguredError`)を送る前に投げる

| outcome | 欄 | 意味 |
|---|---|---|
| `accepted` | `messageId`(読めなければ null) | 業者が受け付けた |
| `unknown` | `reason`: `timeout`・`connectionLost`・`serverError` | 送り始めた後、答えが分からないまま終わった |
| `refused` | `reason`: `invalidNumber`・`rateLimited`・`unavailable`、`code`(業者の誤りの番号か null) | はっきり断られたか、つながらなかった |

- `createTwilioSmsSender({ config?, timeoutMs? })`: 既定は設定の鍵と 15 秒

## Extension

- 設定 `src/config/lib/sms.config.ts`(`SmsOverride`)の `twilio`: `accountSid`・`apiKeySid`・`apiKeySecret`・`sender`。どれも値を返す関数で、送る時に読む。手順: [docs/setup/services/twilio.md](../../../docs/setup/services/twilio.md)
- 別の業者を使うなら、自分の lib で `SmsSender` の形を作る

## Internals

### Twilio

- Messages API に fetch で 1 回だけ POST する。同じ要求を見分ける鍵が Twilio に無いので、答えが分からなくても送り直さない。転送(3xx)も追わず、断られた物とする
- `validForSeconds` は 1〜36000 の整数に収めて `ValidityPeriod` に付ける。過ぎた文を Twilio は届けない
- 答えの読み方
  - 2xx = `accepted`。本文が読めなくても変わらない
  - 21211・21614 = `invalidNumber` / 429・20429・14107 = `rateLimited` / ほかの 4xx と、業者の番号のある 5xx = `unavailable`
  - 業者の番号の無い 5xx・時間切れ・途中の切断 = `unknown`
  - 接続が 1 度も開かなかった(名前が引けない・拒否・接続の時間切れ)= `refused` の `unavailable`
- 時間の上限 15 秒は本文を読み終えるまでの全体に掛かる。fetch の接続の上限(10 秒)より長いので、つながらなかった時は `refused` に分かれる
- ログを書かず、誤りと結果に鍵・番号・本文・元の誤りを入れない
- 成功の状態コードと誤りの本文の形は Twilio の文書に無く、本物の応答ではまだ確かめていない

## Verification

- `pnpm test src/lib/sms`(要求の形・答えごとの結果・時間切れ・未設定。fetch を差し替える)
