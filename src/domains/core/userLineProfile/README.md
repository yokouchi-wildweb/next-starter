# userLineProfile

## Overview

- 表 `user_line_profiles`(旧の LINE 連携の行)の宣言(`entities/**`)だけを持つドメイン。02-9 で行を auth の身元・通知の許可へ写し、02-10 で表とこのドメインを消す
- `entity.json` は `registered: false`: サービス・route・汎用 API(`/api/userLineProfile`)は無い。読み書きする物も無い
- 機能のルール `userLineProfile`(`src/featureGate/rules/userLineProfile.ts`)は住所を持たず、02-10 まで表の宣言を開けておくだけ

### LINE の連携は今どこにあるか

- つなぐ・ログイン: auth のつながりの流れ(`GET /api/auth/connections/line/start?use=<login | notify>&redirect_after=<パス>` → `/api/auth/connections/line/callback`)。提供元の項目は lib line の `lineConnectionProvider`
- 外す: `DELETE /api/me/connections/line/notify`(画面 `/mypage/connections`)
- LINE の userId: auth の身元の行(`auth_identities` の issuer + subject)だけ。読むのは auth の公開の読み口 `listNotifyRecipients(userIds, lineConnectionProvider)`(`@/domains/core/auth/services/server/connections`)
- 通知の用途 `notify`: messaging の項目 `src/domains/core/messaging/plugs/connectionUses/notify.ts`(つないだ時に許可の `provider_state` = `{ friend, changedAt }` を置く)。送るのは messaging の LINE のチャネル(友だちでない = `friend === false` は飛ばす)
- webhook: auth の汎用の受け口 `POST /api/webhook/[provider]`(`/api/webhook/line`)。follow・unfollow は auth の `connectionEvents` の項目 `lineFriendStatus` が友だちの状態を書き直す

## Related

- LINE のライブラリ・つなぎ方・送り方: `src/lib/line/README.md`
- つながりの流れ・公開の読み口・提供元の出来事: `src/domains/core/auth/README.md` Usage「外部の提供元のつながり」「提供元の出来事」
- 通知の用途と LINE のチャネル: `src/domains/core/messaging/README.md`
