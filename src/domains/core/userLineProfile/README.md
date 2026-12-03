# userLineProfile

## Overview

- LINE のプロフィール(ログイン中の利用者と LINE の userId の連携、`user_line_profiles`)を持つドメイン
- LINE の webhook(`POST /api/webhook/line`)は auth の汎用の受け口 `/api/webhook/[provider]`(常設)が受け、イベントの処理は auth の増設点 `connectionEvents` の項目(`src/domains/core/auth/README.md`「提供元の出来事」)。このドメインは webhook の項目を持たない(`user_line_profiles` に友だちの状態などの欄は無い)
- auth の受け口 `externalIdOwners` に項目 `plugs/externalIdOwners/line.ts` を差す: LINE ログインの発行元の subject = LINE の userId を連携で持つ利用者を `user_line_profiles` から答える(外部ログインの戻りで新しい利用者を作る前に auth が聞く。持っていれば auth の設定 `sameEmailPolicy` が決める、`src/domains/core/auth/README.md` Extension)。このドメインが閉じていれば答えない

## Related

- LINE の連携の route・ライブラリ: `src/lib/line/README.md`
- 旧 → 新: 点 `userLineProfileWebhookHandlers`(`export const handler: LineWebhookEventHandler` {eventType, handle(event)})→ auth の点 `connectionEvents`(`<ドメイン>/plugs/connectionEvents/<名前>.ts` の `export const item: ConnectionEventHandler` {provider: "line", kinds, handle(ctx, tx)}、LINE のイベントは `ctx.event.payload`)
