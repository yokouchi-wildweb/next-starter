# providerEvent — 提供元の出来事

## Overview

- 外の提供元(決済・LINE・メールの配信など)から webhook で届く出来事の「受け取りの記録」と、その処理の待ち行列を持つドメイン(D61 (4))
- 表は `provider_event_receipts` 1 つ(提供元・出来事の id・受けた時刻・中身・処理した時刻・失敗の回数と最後の誤り、一意 (提供元, 出来事の id))
- webhook の受け口の形: 署名を確かめる → 記録を書く → 処理 → 処理済みの印。処理済みの重複は処理しない
- 厳しい段(切り替えの凍結)で記録だけした行と処理に失敗した行は、cron `provider-event-replay` が増設点 `providerEventProcessors` の項目で後で流し直す
- 常設(`alwaysOpen`): 連絡の webhook は門を持たず常に開くので、どれかの受け口が開いている間は表が要る
- 決まり: 札 `.claude/rules/items/domains/providerEvent.md`

## Usage

受け口(route か、そのドメインの受け口のファイル)が署名を確かめた後に呼ぶ。

```ts
import { providerEventService } from "@/domains/core/providerEvent/services/server";
import { isFreezeStrict } from "@/lib/drizzle";

const receipt = await providerEventService.recordReceipt({ provider: "messaging:email:resend", eventId, payload: storedEvent });
if (receipt.processed) return; // 処理済みの重複
if (isFreezeStrict()) return; // 厳しい段は記録だけ(cron provider-event-replay が後で流す)
const outcome = await providerEventService.processReceipt(receipt.id, async (claimed, tx) => {
  await apply(claimed.payload, tx); // 記録の payload だけで処理できる形にしておく(後で流す時も同じ)
});
// outcome.status: "processed" | "skipped"(処理済み・ほかが押さえている)| "failed"(error・attempts・quarantined)
```

今の受け口と記録の provider:

- `POST /api/webhook/payment`: `payment:<提供元>`、出来事の id = 生の本文の sha256(`eventIdOfBody`。決済の契約が出来事の id を渡さないため)。厳しい段でも受け口の中で処理する(決済の完了)。500 で答えた時(提供元に送り直させる)は印を付けない。処理の項目は持たない(後で流さない)
- `POST /api/webhook/[provider]`(auth の汎用の受け口、LINE は `/api/webhook/line`): `connection:<提供元の項目>`、出来事の id = 項目が解いた id(LINE は `webhookEventId`)、payload = 解いた出来事。項目 auth の `connectionEvents`
- `POST /api/webhook/messaging/[channel]/[provider]`: `messaging:<送信チャンネル>:<提供元>`、出来事の id = `providerEventId`、payload = 正規化した事件。項目 messaging の `channelWebhook`(`message_events` の一意はそのまま 2 つ目の守り)

3 つともメンテナンスの宣言は `"always"`(どの段でも受ける)。

## API

入口 `@/domains/core/providerEvent/services/server`:

- `providerEventService.recordReceipt({ provider, eventId, payload }, tx?)` → `{ id, duplicate, processed }`: 1 行書く。同じ (provider, eventId) があれば書かずにその行(`duplicate: true`、`processed` = その行が処理済みか)。provider・eventId が空なら投げる
- `providerEventService.markProcessed(id, tx?)`: 処理済みの印(`processed_at = now()`)
- `providerEventService.processReceipt(id, process)` → `ProcessReceiptOutcome`: 1 行 = 1 つの取引(ふつうの取引。送り箱は閉じうる機能 outbox なのでこの入口は読まない: 外への副作用を積む処理の項目が自分で確かめて積む)
  - 行を押さえる(`claimUnprocessed`、`FOR UPDATE SKIP LOCKED`)→ `process(receipt, tx)` → 同じ取引で処理済みの印。処理済み・押さえられない行は `skipped`
  - `process` が投げたら取引ごと戻り、取引の外で `attempt_count + 1`・`last_error`(`failed`、`error`・`attempts`・`quarantined`)。投げない
- `providerEventService.runProviderEventReplay({ budgetMs })` → 件数(`outcomes`・`unhandled`)と予算の結果: 項目の頭で始まる未処理の行を、受けて 1 分より前の物から古い順に(cron `provider-event-replay`、5 分ごと、メンテナンス `"pass"`)
  - 失敗が上限の行は拾わない。同じ実行の中で失敗した行は拾い直さない。項目の頭が重なれば投げる
- 部品: `claimUnprocessed(id, tx)`・`recordFailure(id, error)`・`listUnprocessed({ prefixes, receivedBefore, maxAttempts, limit })`、`RECEIPT_MAX_ATTEMPTS`(10)
- `eventIdOfBody(rawBody)`: `sha256:<hex>`(出来事の id を渡さない提供元の代わり)
- `payloadOfBody(rawBody)`: JSON ならその値、ほかは `{ raw }`
- 型(`@/domains/core/providerEvent/types`): `PendingReceipt` = `{ id, provider, eventId, payload, attemptCount, receivedAt }`・`ProviderEventProcessor`

## Extension

- 処理の項目(増設点 `providerEventProcessors`、0 個以上、`<ドメイン>/plugs/providerEventProcessors/<名前>.ts` の `export const processor: ProviderEventProcessor`、置いたら `pnpm generate extensions`)
  - 項目 = `{ prefix, process(receipt, tx) }`。受け持つ記録の provider の頭(項目どうしで重ならない)と、記録 1 行の処理(処理済みの印と同じ取引、何度呼ばれても同じ結果になる形で)
  - 受け口も同じ処理を `processReceipt` で走らせる(記録の payload だけで処理できる形にして記録する)。門番で閉じたドメインの項目は外す
  - 上流: auth の `connectionEvents`(`connection:`)・messaging の `channelWebhook`(`messaging:`)。決済(`payment:`)は持たない

## Internals

- 書き込みは `insert … on conflict (provider, event_id) do nothing returning id`、衝突したら行を読み直す(`services/server/store.ts`)
- 厳しい段: 「いつも通す」経路は `allowFrozenWrites("always-route")` の中で走るので記録を書ける。処理を後に回すかは受け口が決める(`isFreezeStrict()`)。後で流す cron は `"pass"` なので凍結の間は飛び、解けた後の回で流す
- 保持: 処理を終えて 30 日(`constants` の `PROCESSED_RECEIPT_RETENTION_DAYS`)の行は増設点 expiryRules の項目 `plugs/expiryRules/processedReceipts.ts` が消す(payload は利用者のデータを含む = `pii: true`)。未処理の行は消さない
- 索引: 一意 (provider, event_id)・(processed_at, received_at)(未処理の古い順・処理済みの古い行)
- 隔離した行(`attempt_count` が上限、processed_at が null): 保持の削除の対象外のまま残る。原因を直したら `attempt_count` を 0 に戻すと次の回で流れる(`last_error` が手がかり)

## Verification

- `pnpm test src/domains/core/providerEvent`(`receipts.test.mts`: 偽の表で記録・重複・1 行の処理(押さえ・印・失敗の数え・隔離)・後で流す(頭・古い順・上限・重なり))
- 受け口の側: `src/domains/core/messaging/services/server/webhooks/applyEvents.test.ts`、`src/domains/core/auth/services/server/connections/events/events.test.ts`
