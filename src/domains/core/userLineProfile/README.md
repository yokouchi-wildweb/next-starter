# userLineProfile

## Overview

- 表 `user_line_profiles`(旧の LINE 連携の行)の宣言(`entities/**`)だけを持つドメイン。切り替えの命令 `auth:switch`(auth の埋め戻し)が行を auth の身元・通知の許可へ写す。宣言は先端に 02-9 の形のまま残し(D121: fork が先端を一度に取り込んで先端の版で切り替えを流すため)、表とこのドメインを消すのは計画書 03
- `entity.json` は `registered: false`: サービス・route・汎用 API(`/api/userLineProfile`)は無い。読み書きする物も無い
- 機能のルール `userLineProfile`(`src/featureGate/rules/userLineProfile.ts`)は住所を持たず、表の宣言を開けておくだけ(既定は閉。閉じた fork では db:push がこの表を作りも消しもしない)。埋め戻し・確かめは機能の開閉を見ずに表が在るかを読む(`to_regclass`)

### LINE の連携は今どこにあるか

- つなぐ・ログイン: auth のつながりの流れ(`GET /api/auth/connections/line/start` → `/api/auth/connections/line/callback`)。クエリは `intent`(`login` 既定 / `signup`)と `redirect_after` だけで、用途は渡さない。URL は `connectionStartUrl("line", { redirectAfter?, intent? })`(`@/domains/core/auth/services/client/connectionStartUrl`)で作る。つながりは提供元ごとに 1 つで、ログイン中につなぐと開いた用途(login・notify)を全部許す。提供元の項目は lib line の `lineConnectionProvider`
- 外す: `DELETE /api/me/connections/line`(その提供元の用途を全部外す。最後のログインの方法なら 409。画面 `/mypage/connections`)
- LINE の userId: auth の身元の行(`auth_identities` の issuer + subject)だけ。読むのは auth の公開の読み口 `listNotifyRecipients(userIds, lineConnectionProvider)`(`@/domains/core/auth/services/server/connectionReads`)
- 通知の用途 `notify`: messaging の項目 `src/domains/core/messaging/plugs/connectionUses/notify.ts`(つないだ時に許可の `provider_state` = `{ friend, changedAt }` を置く)。送るのは messaging の LINE のチャネル(友だちでない = `friend === false` は飛ばす)
- webhook: auth の汎用の受け口 `POST /api/webhook/[provider]`(`/api/webhook/line`)。follow・unfollow は auth の `connectionEvents` の項目 `lineFriendStatus` が友だちの状態を書き直す

## Related

- LINE のライブラリ・つなぎ方・送り方: `src/lib/line/README.md`
- つながりの流れ・公開の読み口・提供元の出来事: `src/domains/core/auth/README.md` Usage「外部の提供元のつながり」「提供元の出来事」
- 通知の用途と LINE のチャネル: `src/domains/core/messaging/README.md`
