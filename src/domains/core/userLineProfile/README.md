# userLineProfile

## Overview

- LINE のプロフィールと Webhook のイベント処理を持つドメイン
- Webhook(`POST /api/webhook/line`、メンテナンスの宣言 `"always"`)はイベントごとに受け取りの記録(providerEvent、provider `line`・`webhookEventId`)を通してから項目へ渡す(`services/server/receiveWebhookEvents.ts`): 処理済みの重複は渡さず、厳しい段は記録だけ
- Webhook のイベントごとの処理は点 `userLineProfileWebhookHandlers`: 差す側の `<ドメイン>/plugs/userLineProfileWebhookHandlers/<名前>.ts` に `export const handler: LineWebhookEventHandler`(`eventType` と `handle`)を置き、`pnpm generate extensions`。上流の項目は 0(イベントは何もせず 200)
- auth の受け口 `externalIdOwners` に項目 `plugs/externalIdOwners/line.ts` を差す: LINE ログインの発行元(`https://access.line.me`)の subject = LINE の userId を連携で持つ利用者を `user_line_profiles` から答える(外部ログインの戻りで新しい利用者を作る前に auth が聞く。持っていれば auth の設定 `sameEmailPolicy` が決める、`src/domains/core/auth/README.md` Extension)。このドメインが閉じていれば答えない

## Internals

- 同じ `eventType` の項目は一覧の順(差す側 → ファイル名の順)に全部呼ばれ、1 つ失敗してもログに残して続ける。項目のドメインが閉じていれば呼ばない(route が `gate.plugs` で外す)

## Related

- 書き方と例: `src/lib/line/README.md`「Webhook イベント処理」
- 点の仕組み: `scripts/structure/extensions/README.md`「plugs の点」
