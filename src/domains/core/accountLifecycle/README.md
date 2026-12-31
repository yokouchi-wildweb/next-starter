# accountLifecycle — 休会・退会・復帰

## Overview

本人がアカウントを休会する・退会する・休会から戻る手続きを集めた、表を持たない core ドメイン。状態は user の列 `status`、遷移の記録は user の `user_status_histories` が持つ。users は自分で書かず、user の名前のある入口(`userService.pauseUser` / `reactivateUser` / `withdrawUser`)を呼ぶ。

- 休会: `active` → `inactive` を `userService.pauseUser`(状態の履歴 `self_pause`・節目 statusChanged)と監査 `user.paused` を 1 つの節目の TX で
- 退会: `active` → `withdrawn` を user の `userService.withdrawUser`(状態の履歴・節目 statusChanged・節目 cleanup = 他ドメインの後片付け、受け口 userLifecycle)と監査を 1 つの節目の TX(一番外 `withAfterCommit`(`@/lib/drizzle`))で。同じ TX で全部の端末のセッションが失効する(節目 statusChanged の auth の項目。後で同じアカウントに戻っても、退会の前のセッションは使えない)
- 復帰: `inactive` → `active` を `userService.reactivateUser`(`self_reactivate`)と監査 `user.reactivated` を 1 つの節目の TX で
- 画面: `/mypage/pause`(`Pause`)・`/mypage/withdraw`(`Withdraw`)・`/reactivate`(`Reactivate`)・`/reactivate/complete`・`/mypage/other`(`OtherActions` = 休会・退会の入口。閉じた機能のカードは棚の Link(`@/components/Navigation/Link` の Link。閉じた機能へのリンクは描かない)が描かない)。ルートは `src/app/(user)/...`
- 呼び出しの層: 画面の部品 → hooks `usePause` / `useWithdraw` / `useReactivate` → ClientService(`services/client`)→ API → ServerService(`services/server`)

## API

- `POST /api/account-lifecycle/pause`・`/withdraw`: 認証済み。成功の後に userLoginEvent の `recordLogoutEvent` と Cookie の削除
- `POST /api/account-lifecycle/reactivate`: 休会中(`inactive`)だけ。Cookie を出し直す

## Extension

設定の持ち主 `config.ts`(既定・型 `AccountLifecycleOverride`・合成 `accountLifecycleConfig`)、上書き `src/config/domains/accountLifecycle.config.ts`(値はリテラル。置き方: `src/config/README.md`)。

- `withdraw.description: string`: 退会の画面(`/mypage/withdraw`)の説明文。`WithdrawDescription` が 1 つの段落で出し、`\n` は改行になる。既定は 2 文(データにアクセスできなくなる・再利用は新規登録)。画面を写さずに文だけ変える受け口

## Internals

### 入切

- 門番の規則 `pause`(`/api/account-lifecycle/pause`)・`withdraw`(`/api/account-lifecycle/withdraw`)と、マイページ × 機能の規則(親 `pageMypage` と子の両方に依存する規則)`mypagePause`・`mypageWithdraw`・`mypageOther` がパスを閉じる
- このフォルダはどの規則の `domains` にも載らない常設: 表・汎用 API・cron を持たず、閉じる物はパスだけ
- 門番の規則 `pause` は復帰のパス(`/reactivate` と `/api/account-lifecycle/reactivate`)を載せない(後から閉じても既に休会中の人が API で戻れるように)。画面 `/reactivate` は loader が `pause` の閉で notFound を返す

### ほかのドメインに残すもの

- user: 列 `status` と状態の書き込み(`userService.pauseUser` / `reactivateUser` / `withdrawUser`。状態の履歴と節目 statusChanged も user が書く。`withdrawUser` は管理のソフトデリートも使う)・読み `userService.get`・節目の TX の一番外 `withAfterCommit`(`@/lib/drizzle`)
- userLoginEvent: `recordLogoutEvent`(route が呼ぶ)
- auth: セッションの Cookie の発行・削除、退会の時の全セッションの失効(userLifecycle の項目 `sessionInvalidation`)

## Verification

- 設定の合成: `pnpm test src/domains/core/accountLifecycle/config.test.ts`
- 退会(本人・論理削除・管理者の変更)でセッションが失効し、戻った後も前のセッションは切れたまま(実 DB): `pnpm test --db src/domains/core/accountLifecycle/services/server/withdraw.db.test.ts`

## Related

- 状態と履歴・退会の後始末の受け口: `src/domains/core/user/README.md`
- 門番の規則: `src/featureGate/README.md`
