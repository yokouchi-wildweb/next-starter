# providerEvent — 提供元の出来事

## Overview

- 外の提供元(決済・LINE・メールの配信など)から webhook で届く出来事の「受け取りの記録」を持つドメイン(D61 (4))
- 表は `provider_event_receipts` 1 つ(提供元・出来事の id・受けた時刻・中身・処理した時刻、一意 (提供元, 出来事の id))
- webhook の受け口の形: 署名を確かめる → 記録を書く → 処理(今は受け口の中で) → 処理済みの印。処理済みの重複は処理しない
- 常設(`alwaysOpen`): 連絡の webhook は門を持たず常に開くので、どれかの受け口が開いている間は表が要る
- 汎用の受け口(記録の後に応答し、未処理の行を後で流す)と処理の項目は持たない(02-5)
- 決まり: 札 `.claude/rules/items/domains/providerEvent.md`

## Usage

受け口(route か、そのドメインの受け口のファイル)が署名を確かめた後に呼ぶ。

```ts
import { providerEventService } from "@/domains/core/providerEvent/services/server";

const outcome = await providerEventService.receive(
  { provider: "line", eventId: event.webhookEventId, payload: event },
  () => dispatch(event),
  { recordOnlyWhenStrict: true },
);
// outcome.status: "processed"(処理した)| "skipped"(処理済みの重複)| "deferred"(厳しい段で記録だけ)
```

今の受け口:

- `POST /api/webhook/payment`: provider `payment:<提供元>`、出来事の id = 生の本文の sha256(`eventIdOfBody`。決済の契約が出来事の id を渡さないため。契約が持てば置き換える)。厳しい段でも処理する(決済の完了)。500 で答えた時(提供元に送り直させる)は印を付けない
- `POST /api/webhook/line`: provider `line`、出来事の id = `webhookEventId`、イベントごと。厳しい段は記録だけ
- `POST /api/webhook/messaging/[channel]/[provider]`: provider `messaging:<送信チャンネル>:<提供元>`、出来事の id = `providerEventId`、事件ごと。厳しい段は記録だけ(`message_events` の一意はそのまま 2 つ目の守り)

3 つともメンテナンスの宣言は `"always"`(どの段でも受ける)。

## API

入口 `@/domains/core/providerEvent/services/server`:

- `providerEventService.recordReceipt({ provider, eventId, payload }, tx?)` → `{ id, duplicate, processed }`: 1 行書く。同じ (provider, eventId) があれば書かずにその行(`duplicate: true`、`processed` = その行が処理済みか)。provider・eventId が空なら投げる
- `providerEventService.markProcessed(id, tx?)`: 処理済みの印(`processed_at = now()`)
- `providerEventService.receive(input, process, { recordOnlyWhenStrict?, shouldMark? })` → `ReceiveOutcome<R>`: 記録 → 処理 → 印を 1 つで
  - 処理済みの重複 → `skipped`(process を呼ばない)
  - 記録だけで処理済みでない行(処理の失敗・厳しい段の記録)は処理し直す
  - `recordOnlyWhenStrict` で厳しい段(`isFreezeStrict()`、`@/lib/drizzle`)→ `deferred`(process を呼ばず、processed_at は null)
  - process が投げたら印を付けずに投げ直す。`shouldMark(result)` が false の答えにも印を付けない
- `eventIdOfBody(rawBody)`: `sha256:<hex>`(出来事の id を渡さない提供元の代わり)
- `payloadOfBody(rawBody)`: JSON ならその値、ほかは `{ raw }`

## Internals

- 書き込みは `insert … on conflict (provider, event_id) do nothing returning id`、衝突したら行を読み直す(`services/server/store.ts`)
- 厳しい段: 「いつも通す」経路は `allowFrozenWrites("always-route")` の中で走るので記録を書ける。処理を後に回すかは受け口が決める(`recordOnlyWhenStrict`)
- 保持: 処理を終えて 30 日(`constants` の `PROCESSED_RECEIPT_RETENTION_DAYS`)の行は増設点 expiryRules の項目 `plugs/expiryRules/processedReceipts.ts` が消す(payload は利用者のデータを含む = `pii: true`)。未処理の行は消さない
- 索引: 一意 (provider, event_id)・(processed_at, received_at)(未処理の古い順・処理済みの古い行)

## Verification

- `pnpm test src/domains/core/providerEvent`(`receipts.test.mts`: 偽の表で記録・重複・印・失敗で印を付けない・厳しい段の記録だけ)
- 受け口の側: `src/domains/core/messaging/services/server/webhooks/applyEvents.test.ts`、`src/domains/core/userLineProfile/services/server/receiveWebhookEvents.test.mts`
