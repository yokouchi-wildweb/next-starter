# demo — デモ(デモモード・デモのログイン・デモ利用者の管理)

## Overview

- デモモード・デモのログイン・管理画面のデモ利用者の一覧を持つ、表を持たない core ドメイン。デモ利用者の印は user の列 `is_demo`(user に残す)
- 使う時・直す時の決まりは札 .claude/rules/items/domains/demo.md にある。この README は使い方と仕組み

## API

- `demoConfig`(`config.ts`): 下の Extension の表の値
- `DEMO_USER_ID_KEY`(`constants`): 同じブラウザで同じデモ利用者に戻るための localStorage のキー
- server `demoLogin`(`services/server/demoLogin.ts`): 覚えた ID のデモ利用者か新しいデモ利用者でセッションを発行する
- client: `demoLogin`(POST `/api/demo-login`)・`bankTransferVision`(POST `/api/demo/bank-transfer-vision`、振込明細画像の判定デモ。入力と応答の型は `types/bankTransferVision.ts`)
- hooks: `useDemoLogin`(/demo-login の画面)・`useBankTransferVisionDemo`(/demo/bank-transfer-vision の画面。結果・読み込み中・エラーの文言)
- 部品: `DemoUserList`(/admin/users/demo の一覧、入口 `components/index.ts`)
- API ルート: `POST /api/demo-login`(`src/app/api/demo-login/route.ts`、公開・レート制限のカテゴリ `guestLogin`)
- 画面: `/demo-login`(`src/app/(user)/(auth)/demo-login/`)・`/admin/users/demo`(`src/app/admin/(protected)/users/demo/`)

## Extension

設定は `config.ts`、上書きは `src/config/domains/demo.config.ts`。

| 鍵 | 既定 | 読み手 |
|---|---|---|
| `mode.enabled` | `false` | proxy の項目 `plugs/proxyHandlers/demoMode.ts`(有効ならデモ利用者以外を `mode.redirectTo` へ転送) |
| `mode.allowedPaths` / `mode.allowedPrefixes` | `["/demo"]` / `["/_next", "/api", "/admin", "/assets"]` | 同上(完全一致 / 前方一致で転送しないパス) |
| `mode.redirectTo` | `"/demo"` | 同上 |
| `session.maxAgeSeconds` | `600` | auth の `demoSessionMaxAgeSeconds`(デモのログインの機能 `demoLogin` が開のときだけ、閉なら通常の長さ) |
| `adminList.selectionTable` | `false` | `components/DemoUserList` の表(選択のテーブル) |
| `guestExpiry.enabled` / `guestExpiry.days` | `false` / `7` | 増設点 expiryRules の項目 `plugs/expiryRules/guestDemoUsers.ts`(ゲストのデモ利用者を最後の利用から `days` 日で物理削除) |

- ゲストのデモ利用者の期限の削除(`guestExpiry`): 1 本の定期処理 `expiry-prune`(`src/lib/cron`、新しい cron は足さない)が項目 `guestDemoUsers` を走らせる
  - ゲスト = デモのログインが作る匿名の行。条件は `utils/guestDemoUser.ts` の 1 か所(SQL `GUEST_DEMO_USER_WHERE` と同じ意味の TS `isGuestDemoUser`): `is_demo` かつ `provider_type` custom かつ `provider_uid` が `demo-user-` で始まり `email` が無い。シードのデモの行(email あり)・管理画面で作るデモの行は当たらない。ゲストは身元を持たない(D97)。この条件は users の古い列の上にあり、古い列を消す 02-10 の前にデモの持つ印へ移す
  - 今の users の列の上の条件。シート 02 で身元の表に移った時、D16 の「`is_demo` かつ身元を持たない」に置き換える
  - 期限: `COALESCE(last_authenticated_at, created_at)` が `days` 日より前(規則は `created_at` の経過で先に絞り、COALESCE は `where`)
  - 消し方: `remove` = `services/server/guestExpiry.ts` が 1 人ずつ、行を読み直してまだゲストで期限より前かを確かめてから `userService.hardDelete({ userId, reason: "demo_guest_expired" })`(監査 `user.hard_deleted`・節目 `hardDeleting`・ファイルの片付け。users へ直の DELETE はしない)。選んだ後にログインした人は残る、もう無い行は消せたと数える、1 人の失敗は次の回にもう一度
  - 個人情報の削除ではない(`pii: false`)。止めるのは値 `guestExpiry.enabled: false`(既定)か上書き
- 新しいデモ利用者に行を足すときは user の点 `userLifecycle` に項目を差す(自分のドメインの `plugs/userLifecycle/<名前>.ts`、節目 `created` で `event.via === "demo"` のときだけ)。デモ利用者を作る user の書き手が節目を走らせる(`src/domains/core/user/Extension.md`)

## Internals

### 入切

- 門番の規則 `demoPages`(/demo・/api/demo)・`demoLogin`(/demo-login・/api/demo-login)・`adminDemoUsers`(/admin/users/demo、demoLogin に依存)が住所を閉じる
- このフォルダはどの規則の `domains` にも載らない常設(常に開): 表・汎用 API・cron を持たず、常時動く proxy の項目 demoMode が値を読むため
- 値の読み手はそれぞれ、その値に意味を与える機能の入切を確かめている(demoMode = demoPages、auth のセッションの長さ = demoLogin、デモ利用者の一覧 = adminDemoUsers)

### ほかのドメインに残すもの

- デモ利用者の行を作る処理(`createGuestDemoUser`・管理の `createDemoUser`)と列 `is_demo` は user(users への書き込み・状態の履歴・名前の規則は user の持ち物)。demoLogin はそれを呼ぶ
- セッションの長さの部品 `demoSessionMaxAgeSeconds` とトークンの発行は auth(`services/server/session/sessionToken.ts`)
- 管理のデモ利用者の作成の画面(`DemoUserCreate`)は user の管理の部品
