# user ドメイン

## Overview

ユーザー管理の core ドメイン。ユーザーテーブル `users`・ロールの定義・状態とその遷移の記録・表示名の規則・退会と削除の後始末を持つ。

- メールは正規化した形で持ち、1 メール 1 アカウント(部分一意 `users_email_uq`、退会・論理削除の行も、D73)。本人の登録とメールの変更は Gmail の点違いも同じ人と見る(D178、API.md)。パスワード・ロックの数・ログインの身元は users に無い(auth の身元と資格の表)
- 電話番号は 1 番号 1 人(一意の列 `phone_number`)で、退会・論理削除した人の番号は空く。凍結(`banned`)された人の番号だけは、削除した後も残る(決まりは [Internals.md「電話番号」](./Internals.md#電話番号))
- 文書の分け方: 一覧と型・口の契約は `API.md`、仕組み(ロールの流れ・利用できる利用者・表示名の一意性・削除・状態の履歴)は `Internals.md`

### ユーザーステータス

ユーザーのビジネス上の状態は `users.status` 1列で一元管理する（ラベルは `USER_STATUS_LABELS`）。

| ステータス | ラベル | 意味 | 主な遷移元 |
|-----------|--------|------|-----------|
| `pending` | 仮登録(新しくは作られない) | 本登録の前の古い行 | - (本登録の送信が同じ users.id で `active` に戻す) |
| `active` | 有効 | 通常利用可能 | 本登録フォームの送信・`withdrawn` からの戻り（`registration/createSignupUser.ts`）、`inactive` から復帰（accountLifecycle の `reactivate.ts`） |
| `inactive` | 休会中 | ユーザー自身による一時休止 | `active` から本人操作（accountLifecycle の `pause.ts`） |
| `suspended` | 処分保留 | 管理者による一時的な利用制限（復帰可能） | 管理者のステータス変更 |
| `banned` | 永久追放 | 規約違反等による恒久的な利用停止 | 管理者のステータス変更 |
| `security_locked` | セキュリティロック | 不正ログイン試行の検知等によるロック | 自前のパスワードの続けての失敗（移すのは `userService.lockForSecurity`、数える決まりは auth の `authConfig.authLockout`。上流の値では管理者だけ）・管理者の変更 |
| `withdrawn` | 退会済み | 退会済み（登録し直すと同じ users.id で `active` に戻る） | `active` から本人退会（accountLifecycle の `withdraw.ts`）、管理者のソフトデリート |

| 定数 | 値 | 用途 |
|------|-----|------|
| `USER_AVAILABLE_STATUSES` | `active` | サービス利用可能 = ログイン済みとして扱うステータス。ページの守り(guard.ts / createLoader)の `allowStatuses` 既定値、API の Factory の認可（`apiAccess` の evaluateApiAccessRule、`allowStatuses` の既定値）が参照 |
| `USER_REGISTERED_STATUSES` | `active` / `inactive` / `suspended` / `banned` / `security_locked` | 本登録済み = 再登録不可。auth の重複の確かめ・パスワードの再設定・以前の土台の人の判断が参照 |

「利用不可」グループは `!USER_AVAILABLE_STATUSES.includes(status)` で表現できるため定義しない。

`active` 以外でログインした場合の扱いは範囲の守りの `statusRedirects` が振り分ける（`(user)/(protected)/guard.ts`: `inactive` → `/reactivate`、`suspended` / `banned` / `security_locked` → `/restricted`、`pending` / `withdrawn` → ログアウトしてサインアップへ。退会は全部の端末のセッションを終わらせるので、退会者は普通ここへ来ず、未ログインとして `/login` へ行く）。ログイン時点で拒否されるステータスの詳細は auth ドメインの `localLogin.ts` / `firebaseSession.ts` を参照。

ステータス遷移の記録は ステータス遷移履歴(表 = [API.md「ステータス遷移履歴の表」](./API.md#ステータス遷移履歴の表user_status_histories)、記録の仕組み = [Internals.md「ステータス遷移履歴」](./Internals.md#ステータス遷移履歴user_status_histories))、操作の監査は audit_logs（`user.withdrew` / `user.status.changed` 等）が担う。

### 他のドメインから users を書く

users の行を書くのは `services/server` だけ(状態の履歴と節目 userLifecycle を必ず通すため)。他のドメインは `userBase` も `UserTable` の書き込みも使わず、`userService` の名前のある入口を呼ぶ:

- 状態: 管理者の変更 `changeStatus(input, tx?)` / 退会 `withdrawUser({ userId, fromStatus, trigger, tx })`(tx 必須)/ 休会 `pauseUser({ userId, fromStatus, tx? })`(inactive、trigger `self_pause`)/ 復帰 `reactivateUser({ userId, fromStatus, tx? })`(active、trigger `self_reactivate`)。どれも状態と履歴(節目 statusChanged)を 1 つの節目の TX で書く。tx を渡すなら一番外は `withAfterCommit`(`@/lib/drizzle`)。どの状態から休会・復帰できるかの判定と監査(`user.paused` 等)は呼び手(accountLifecycle)の業務の決まり
- セッション失効の境界: `invalidateSessionBoundary(userId, tx?)` が `sessions_invalidated_at` を今にして時刻を返す(それより前の JWT が無効になる)。提供元の側の失効と監査は auth の `invalidateSessionsForUser`(banned / security_locked / withdrawn への遷移では auth の userLifecycle の項目が TX の中でこれを呼ぶ)
- 提供元のアカウントの副作用(物理削除の時の削除・ban の時の取り消しと無効化)は user が呼ばない: auth の userLifecycle の項目が節目の TX で送り箱に積む。ログインの名前(メール)は書き手が受け口 userProviderAccount の `setLoginEmail` を呼ぶ。電話番号は `users.phone_number` だけが持ち、提供元へ書かない
- アカウントの種類と身元は auth の身元の表(user は auth を読まず、受け口 userProviderAccount の項目を通す): 自前の身元 `localAccountOf`・選んだ実装のアカウント `providerAccountOf`・ログインの発行元 `loginIssuersOf`・ソフトデリート済みの人の以前の土台のアカウント `formerAccountOf`。ゲストのデモの条件は「is_demo かつメールなし かつ身元なし」(demo の `utils/guestDemoUser.ts`、身元の有無は auth の読み口)
- ログインできる利用者の作り手(管理者・管理画面の一般利用者・デモの管理者と一般利用者・復元)は行と同じ節目の TX で身元を書く: 自前のパスワード = `linkLocalAccount({ userId, subject, passwordHash }, tx)`(自前の身元・login の許可・パスワードの資格)、提供元のアカウント = `settle`。ゲスト・シードのデモ利用者は身元を持たない(D97)
- 提供元のアカウントを作る・消す・パスワードを書くのも user は提供元(Firebase など)を直に呼ばない: 管理画面の一般利用者の作成(`createGeneralUser`)・デモの一般利用者の作成(`createDemoUser`)・ソフトデリートからの復元(`restoreSoftDeletedUser`)は受け口 `userProviderAccount`(0〜1 個、上流は auth の `plugs/userProviderAccount/providerAccount.ts`、auth の資格の操作を通す)に頼む。同じメールは 409・ほかの提供元の誤りは 500・復元のパスワードの書き込みの失敗は 500(今までと同じ)。行の作成が失敗したら作ったアカウントを消す(`remove`)。項目が無い構成では一般利用者をパスワードで作れない(500)
  - ソフトデリートからの復元で拾う行(`findSoftDeletedUser`): 同じメール・作るロールと同じ区分・その区分の種類のアカウントを持つ行だけ。管理者 = 自前の身元、一般 = 口 auth が `local` なら自前の身元、ほかは選んだ実装のアカウント(`generalAccountKind`)。区分が違う行には触れず、同じメールの 409 になる
    - 口 auth が `local` で、以前の土台(Firebase など)のログインの身元だけを持つ人も、管理者と一般の作成は拾う(種類 `former`。自前の身元を持つ行が先)。復元の決まりは同じで、行を戻した後に同じ取引で `giveOwnAccount({ userId, passwordHash }, tx)` が自前の資格を持たせる。前の身元と許可はそのまま残る(ログインには使えない)。デモの作成は拾わず 409(実在の人をデモとして戻さない)。ログインのアカウントを 1 つも持たない行(ゲスト・シードのデモ)は 409
  - 資格の操作の 3 段: 項目の `create` / `setPassword` / `setLoginEmail` は取引の外で呼び(意図 → 提供元)、書き手は自分の節目の TX の中で `settle(intent, userId, tx)` を呼んで意図を閉じる。提供元に写すのは資格だけ(表示名と電話番号は渡さない)。詳細: src/domains/core/auth/API.md「資格の操作」
- 身元つきの利用者は本登録フォームの送信で auth の `createWithIdentity` が作る(user の書き手 `createSignupUser` を auth だけが呼ぶ)。身元を持たない利用者(デモ・シミュレーター・管理の側の記録)は user の公開の `createIdentitylessUser`(API.md)。user の書き手はロールを必須で受け、登録の既定のロールは auth が決める
- `update` / `updateSelf` は status を書かない: status を渡すと 400(黙って捨てない)

## Usage

### ロールを足す

1. **JSON ファイル作成**
   ```bash
   # roles/reviewer.role.json を作成
   ```
   ```json
   {
     "id": "reviewer",
     "label": "レビュアー",
     "category": "user",
     "description": "コンテンツをレビューできる",
     "hasProfile": false
   }
   ```

2. **hasProfile: true の場合** プロフィールの登録 `userProfile/entities/{role}Profile/entity.json`（鍵 `profile`）を作成

3. **生成と DB スキーマ反映**（`user/extensions/roles.ts` と生成物は forge が書く）
   ```bash
   pnpm forge
   pnpm db:push
   ```

ロールの一覧（`user/extensions/roles.ts`）の並びは DB の enum `user_role` の値の並び。今ある値を動かすと drizzle-kit が `DROP TYPE` と users などの列の書き直しを出す（本番の表の書き直し）。足すだけなら `ALTER TYPE ... ADD VALUE` で済む。

- 並びの元は設定 `roleOrder`（`src/config/domains/user.config.ts`、生成器が構文木で読む）。生成は設定の並び → 設定に無いロールは今の一覧の場所 → 新しいロールは末尾。上流は並びを持たない（既定 `[]` = 今の一覧のまま）
- fork は自分の DB の並びを `roleOrder` に書く: 取り込みで上流の roles.ts を取っても、作り直しで自分の並びに戻る（enum の値が動かない）
- 一覧が DB の並びとずれた時: DB の並びを `pnpm ops db inspect query "SELECT unnest(enum_range(NULL::user_role))"` で読んで `roleOrder` に書き、`pnpm forge`。`pnpm db:push:check` が 0 件なら合っている。roles.ts は生成物なので手で並べ替えない

fork がロールを変える上書き（core ロールは `label`・`hasProfile`、足したロールは `label`・`hasProfile`・`enabled`）は、JSON の隣の `<JSON の名前>.override.ts`（`src/domains/core/userProfile/README.md`「fork の上書き」）。

fork で親の持ち物（基準にある JSON。持ち主は所有の道具の `forkAddedFiles` で見る）を道具が変える時は、JSON を書かず・消さずに上書きへ書く:

- `pnpm generate role -- --toggle <id> --on|--off` → `enabled`
- `--delete <id> --remove-json` → ロールは `enabled: false`（プロフィールの JSON は残して 1 行で知らせる）
- `--delete-profile <id>` → `hasProfile: false`（プロフィールの登録 `entities/<role>Profile/` は消さない）
- 自分で足した JSON は今どおり JSON を書く・消す。親の持ち物か見分けられない（親の remote が無い等）時は書かずに止まる

### 退会済みのユーザーを物理削除する

運用者が退会済みのユーザーの行を消す。

- コマンド(運用者): `pnpm task user:hard-delete -- --users <id>[,<id>...] --reason "<理由>" [--dry-run]`
  - 中身は 1 人ずつ `userService.hardDelete`(監査 `user.hard_deleted`・節目 `hardDeleting`)。消すのは `withdrawn` の人だけで、ほかの状態の人が 1 人でも並びに居れば何も消さずに止める
  - 止める鍵は無い: 打ち直すと消えた人は「見つからない」で飛ばす

### 前に退会した人の電話番号を空ける

退会・削除の時に番号を消す前からの行に残る番号を、運用者が 1 度だけ空ける。

- コマンド(運用者): `pnpm task user:free-ended-phone-numbers`(試し走り、件数だけ)→ `pnpm task user:free-ended-phone-numbers -- --apply`
  - 番号と id は出さない。何度打ってもよい(済んだ行は当たらない)
  - 残す行は件数を分けて出す: 凍結された人の行 / 退会の履歴が無い行(凍結されていたか分からない)
  - 履歴が無い行があれば、先に `pnpm task user:status-history-backfill` で履歴を戻して打ち直す。それでも残る行は、凍結された人がいないと確かめてから `--include-unknown` を足して空ける

### 状態をまとめて変える

運用者が複数のユーザーの状態をまとめて変える(規約違反の一斉の処分保留・誤ロックの一斉の解除など)。

- コマンド(運用者): `pnpm task user:bulk-change-status -- --to <状態> (--users <id>[,<id>...] | --file <1 行 1 id のファイル>) --reason "<理由>" [--from <状態>] [--dry-run]`
  - 先に `--dry-run` で変わる人数と飛ばす人(理由つき)を確かめてから、外して打つ。本番は `--env production --confirm=production`
  - ユーザーは id の並びかファイルで渡す(状態で全員を拾う形は無い)。`--from` は渡した並びを「今その状態の人だけ」に絞るだけ
  - 止める鍵は無い: 打ち直すと既に変わった人を飛ばすので、途中で落ちても同じ指定で打ち直せる。実行は `task_runs` に記録され、監査の requestId = その行の id
- サービス: `userService.bulkChangeStatus`(引数と戻り値は [API.md](./API.md))。管理画面から呼ぶときも同じ関数
- 管理の API: `POST /api/admin/user/bulk/status`(管理者のみ、body = サービスの引数 `{ userIds, newStatus, reason, onlyFrom?, dryRun? }`、戻り値 = サービスの結果)。1 回は `userConfig.bulkUpdate.maxIds` 人まで(既定 1000、超えると 400。多い時は画面側で分けて送る)。上流は画面を作らない: fork が画面から dry-run → 確かめ → 本番の順に呼ぶ
- 画面から: `useBulkChangeUserStatus().trigger({ userIds, newStatus, reason, onlyFrom?, dryRun? })`(`userClient.bulkChangeStatus` を上限ずつの束に分けて順に送り、結果をまとめて返す。途中の束の失敗は `ChunkRunError`(`@/utils/runInChunks`)= 何束目まで済んだかと済んだ束の結果)
- 一括操作の部品: `bulkUserStatusAction(meta, options?)`(`@/domains/core/user/components/AdminUserBulkStatusAction`)= 変える先・絞り・理由 → 確かめる(dryRun)→ 実行の小窓つきの `BulkActionItem`。上流は項目を差さない。fork は自分のドメインの `plugs/adminBulkActions/<名前>.tsx` に 1 項目(`domain: "user"` で利用者の一覧を名指す):

```tsx
// <fork のドメイン>/plugs/adminBulkActions/userStatus.tsx
export const bulkAction: UserAdminBulkActionItem = { ...bulkUserStatusAction<User, AdminBulkActionAccess>({ key: "userStatus", lists: ["general"], order: 50 }), domain: "user" };
```
- 1 人ずつ `changeStatus` と同じ道: users の更新・遷移の履歴(trigger `admin_change_status`)・監査 `user.status.changed` を 1 人 1 transaction で書き、確定の後にロック解除の監査(`afterStatusChange`)。banned / security_locked のセッション失効は節目 statusChanged の auth の項目(境界時刻と監査は同じ transaction、提供元の失効は同じ transaction で送り箱に積む)。1 人の失敗は他の人を戻さない
- 変えられる先: `active` / `inactive` / `suspended` / `banned` / `security_locked`。`withdrawn`(退会の流れ `withdraw` がある)と `pending`(登録の途中)は先に止める
- 飛ばす: 知らない id・削除済み・既にその状態・`--from` でない・管理者のカテゴリのロール(管理者は 1 人ずつの画面で)
- `changeStatus(input, tx?)`: tx を渡すと更新・履歴・監査はその transaction の中で書き、確定の後の処理はしない(呼び手が commit の後に `afterStatusChange(before, newStatus, reason)` を呼ぶ)

### 表示名の一意性を有効にする

1. `unique.enabled: true` に変更してデプロイ（以後の新規書き込みから検証開始）
2. 既存の重複を確認: `pnpm task user:name-dedup -- --dry-run`
3. 既存の重複を解消: `pnpm task user:name-dedup`
   - 各グループで `createdAt` 最古のユーザーが元の名前を保持し、他は「名前_2」「名前_3」…に自動リネーム
   - リネームは `base.update` 経由のため audit_logs に記録される
   - 冪等・one-shot（定期実行しない）

DB 制約を使わないため、既存データに重複があっても有効化がブロックされることはない
（有効化〜解消完了までの間、既存重複はそのまま残り、新規の書き込みだけが検証される）。

#### 有効化時の注意

- リネームされたユーザーへの通知は組み込まれていない。 dedup は audit_logs に記録を残すが、
  本人向けの通知（「表示名が変更されました」等）は行わない。必要なら dry-run の結果
  （`renamed` の userId 一覧）をもとに `plugs/messages/<名前>.ts` の定義 + `messagingService.sendMessage` / `sendMessageToMany` で通知するのは
  ダウンストリームの責務
- セッション JWT の name クレームは古いまま残る。 リネーム後、DB 参照
  （loader の getUser()・`requireUserRecord` 経由）の画面は即反映されるが、JWT クレームの name を表示に
  使っている箇所は再ログインまで旧名が見える（実害は表示のみ）

### プロフィール横断検索

ユーザー検索時に、プロフィールテーブルのフィールドも含めて横断検索できる。
テキスト横断検索（`searchQuery`）と構造化フィルタ（`profileWhere`）の 2 つの仕組みを提供。

#### サーバー（SSR ページ / ServerService）

```typescript
import { userService } from "@/domains/core/user/services/server/userService";

// テキスト横断検索
const result = await userService.searchWithProfile("contributor", {
  searchQuery: "田中",
  page: 1,
  limit: 20,
});

// プロフィールフィールドで構造化フィルタ
const result = await userService.searchWithProfile("contributor", {
  profileWhere: { field: "prefecture", op: "eq", value: "東京都" },
  page: 1,
  limit: 20,
});

// 両方の組み合わせ
const result = await userService.searchWithProfile("contributor", {
  searchQuery: "田中",
  profileWhere: {
    and: [
      { field: "prefecture", op: "eq", value: "東京都" },
      { field: "age", op: "gte", value: 20 },
    ],
  },
  page: 1,
  limit: 20,
});
```

#### クライアント（Hook）

```tsx
import { useSearchUserWithProfile } from "@/domains/core/user/hooks/useSearchUserWithProfile";

const { data, total, isLoading } = useSearchUserWithProfile("contributor", {
  searchQuery: "田中",
  profileWhere: { field: "prefecture", op: "eq", value: "東京都" },
  page: 1,
  limit: 20,
});
```

#### クライアント（サービス直接）

```typescript
import { userClient } from "@/domains/core/user/services/client/userClient";

const result = await userClient.searchWithProfile("contributor", {
  searchQuery: "田中",
  profileWhere: { field: "prefecture", op: "eq", value: "東京都" },
  page: 1,
  limit: 20,
});
```

**パラメータ:**
- `searchQuery`: テキスト横断検索。ユーザーの `searchFields`（name, email 等）+ プロフィールの `searchFields` で ILIKE 検索（OR 結合）
- `profileWhere`: プロフィールフィールドの構造化フィルタ（`WhereExpr` DSL）。EXISTS サブクエリとして適用
- 両方指定時は AND 結合。いずれも未指定の場合は通常の `userService.search()` にフォールバック

> API エンドポイント: `GET /api/admin/user/search-with-profile?role=contributor&searchQuery=田中&profileWhere={"field":"prefecture","op":"eq","value":"東京都"}`
> 検索対象のプロフィールフィールドは、プロフィールの登録の `entity.json`（`src/domains/core/userProfile/entities/<role>Profile/`）の `searchFields` で設定する。`profileWhere` の DSL 詳細は `src/domains/core/userProfile/README.md` を参照。

### 一括更新

管理者が複数ユーザーをまとめて更新する経路。列の性質で使い分ける。

| 更新したいもの | 経路 | 動作 |
|------|------|------|
| タグを足す / 外す（既存のタグは残す） | `useBulkAddUserTags` / `useBulkRemoveUserTags` の `trigger(userIds, tagIds)` | 1 文の SQL。再追加は何もしない |
| `adminMemo`、タグの置き換え | `useBulkUpdateByIdsUser`（同じ値）/ `useBulkUpdateUser`（行ごとに違う値） | `base` の一括更新。全件成功か全件失敗か |
| `status` | まとめて `useBulkChangeUserStatus`(下の「状態をまとめて変える」)/ 1 人ずつ `useChangeUserStatus` | 1 人 1 transaction。汎用の一括更新には載せない |
| `role` | 1 人ずつ `useChangeUserRole` | 一括の経路は無い |
| `name` / `email` / `phoneNumber` / パスワード | 1 人ずつ `useUpdateUser` | 一括の経路は無い |

- 認可: 汎用 API の `ADMIN_ONLY`（管理者のみ）
- 許可する列: `src/domains/core/user/config.ts の bulkUpdate` の `userConfig.bulkUpdate.fields`。それ以外の列は黙って捨てず 400
- 上限: 1 回 1000 ユーザー（超えたら 400）。タグの追加・削除はタグ 50 件まで。超える分はクライアントで分割して送る
- タグの追加・削除の結果: `{ count, affectedIds, unknownIds, unknownTargetIds }`（`unknownTargetIds` = 存在しないタグ）。存在しない id（追加では論理削除済みも）はエラーにせず飛ばして返す
- 監査: タグの追加・削除は変わったユーザーごとに `user.relation.added` / `user.relation.removed`（metadata に `field` と `targetIds`）。変化が無ければ記録しない

画面: 管理一覧の一括操作は受け口 `adminBulkActions/` の項目で出す（`src/lib/tableSuite/README.md`「一括操作の受け口」）。上流の既定は一般ユーザーの一覧のタグの一括設定（`adminBulkActions/userTags.tsx`、置き換え）。追加だけの操作が要る fork は自分の項目を足す:

```tsx
// src/domains/core/user/adminBulkActions/addUserTags.tsx（fork の項目）
export const bulkAction: UserAdminBulkActionItem = bulkRelationAction(
  { key: "addUserTags", lists: ["general"], order: 20 },
  { domain: userDisplay, relation: "userTag", mode: "add", label: "タグを追加" },
);
```

足りないタグをその場で作るときは `useCreateUserTag` の `trigger` を `onCreateOption` から呼ぶ（書き方: `src/lib/crud/components/Buttons/README.md`）。

自前の UI なら `useBulkAddUserTags` の `trigger` を `ChecklistPopover` の `onConfirm` から呼ぶ。

### アバターを自前の見た目で変える

自分のアバターの変更・削除の流れを持つ公開の hook（`hooks/useAvatarChange.ts`）。見た目を持たない。マイページのアカウントの部品 `components/common/AccountAvatarSection` はこれを呼んで描いている。

`AccountAvatarSection` の値の指定は `size`・`acceptTypes`・`maxFileSize`・`onAvatarUpdated`。アバター未設定のときに丸の中に出す物（頭文字・別の絵など）は `children` で渡す（省略時は既定の人の形。丸の箱は部品が持つ）。

流れ: 検査（型・サイズ）→ `useAvatarUpload().upload`（用途 `user.avatar`）→ `useUpdateMyProfile().updateProfile({ name, avatarUrl: ref })`（サーバーの storage binding が保存と同じ TX で台帳に紐付ける）→ 保存が失敗（null）なら `discard(objectId)` でアップロードしたファイルを取り消す。削除は `avatarUrl: null` で保存する。

| 引数 | 既定 | 中身 |
|------|------|------|
| `user` | 必須 | 今の利用者。`avatarUrl` の初期値と、保存に送る `name` |
| `acceptTypes` | `DEFAULT_AVATAR_ACCEPT_TYPES`（`STRIP_IMAGE_TYPES` をカンマで連結） | 受け付ける MIME 型。file input の `accept` にもそのまま渡せる |
| `maxFileSize` | `DEFAULT_AVATAR_MAX_FILE_SIZE`（5MB） | 最大ファイルサイズ（バイト） |
| `onAvatarUpdated` | なし | 変更・削除の保存が済んだ後に保存後の利用者で呼ぶ |

戻り値:

- `avatarUrl`: 今のアバターの ref（保存が済むと変わる。未設定 = null）
- `validate(file)`: 検査だけ（状態を変えない）。だめなら文言（`対応していないファイル形式です` / `ファイルサイズは<n>MB以下にしてください`）、良ければ null。選んだ時点の先回りの表示に使う
- `change(file)`: 検査 → アップロード → 保存。保存まで済めば true。検査の失敗・アップロードの失敗・保存の失敗は false で `error` に文言が入る
- `remove()`: アバターを外して保存。済めば true
- `isUploading` / `isRemoving` / `isBusy`: 処理中（`isBusy` = どちらか）
- `error`: 検査・アップロードの失敗の文言、無ければ保存の失敗の文言（`string | null`）。`clearError()` で両方消す
- `acceptTypes` / `maxFileSize`: 実際に使っている値（input の `accept` と案内の表示用）
- 変更と削除は 1 つの鍵を共有する。処理中の `change` / `remove` は何もせず false（ボタンを `isBusy` で無効にするのとは別に、二重の呼び出しを止める）

画像のメタデータ: 用途 `user.avatar` は常に strip（サーバーが再エンコードして GPS / EXIF などを消す）。受け付ける型は strip できる型 `STRIP_IMAGE_TYPES`（具体型の列挙なので iOS は HEIC を JPEG にして渡す）。`acceptTypes` を広げても strip できない型はサーバーが拒む。

fork が自前の見た目で使う（例: `src/app/(user)/(protected)/mypage/_components/ProfileCard.tsx`）:

```tsx
"use client";

import { useRef } from "react";

import { useAvatarChange } from "@/domains/core/user/hooks/useAvatarChange";
import type { User } from "@/domains/core/user/entities";

export function ProfileCard({ user }: { user: User }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { avatarUrl, change, isBusy, error, acceptTypes } = useAvatarChange({ user });
  // 見た目は自由: avatarUrl を描き、押したら inputRef.current?.click()、選んだら change(file)
  // <input ref={inputRef} type="file" accept={acceptTypes} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void change(f); }} />
  // error を出し、isBusy の間は押せなくする
}
```

- 低い層の `useAvatarUpload`（`upload` / `discard`）と `useUpdateMyProfile` はそのまま公開（戻り値の形は変えない）。自前の前処理（縮小など）を挟む流れは低い層を使ってよい
- 回帰: `pnpm test src/domains/core/user`（`hooks/useAvatarChange.test.tsx`・`components/common/AccountAvatarSection.test.tsx`）

### 管理画面の一般ユーザー一覧を作り替える

`/admin/users/general` の一覧（`components/admin/GeneralUserList` = `UserListHeader` + `Table`）は、処理と見た目を分けて公開している。fork が列・並び替え・行の押下を変えるときは、`_components/` に自前の Table を置き、下の hook と列の関数を呼ぶ。

- `useGeneralUserListTable({ onChanged? })`（`hooks/useGeneralUserListTable.ts`）: 一覧の処理。見た目を持たない
- `createGeneralUserListColumns(options)`（入口 `components/admin` から）: 上流の列（並び・セルの中身）を `DataTableColumn<User>[]` で返す。fork は戻り値に自分の列を差し込む
- `UserListHeader`（`components/common/UserListHeader`）: 並び替えの候補 `sortOptions` と既定値 `defaultSort` を渡せる

#### useGeneralUserListTable の戻り値

| キー | 中身 |
|------|------|
| `canAdjustWallet` | ポイント操作を出すか（gate `wallet` が開いていて `walletConfig.enableAdminBalanceAdjust`） |
| `canManage` | 管理モーダルを使うか（`userConfig.enableUserManagement`）。false = 削除の確認ダイアログ |
| `canMemo` | メモの列を出すか（`userConfig.enableUserMemo`） |
| `selection` | `{ enabled, behavior, selectionMode }`（`userConfig.userListPage`。`enabled` = `enableSelectionTable.general`） |
| `bulkActions` / `onBulkDone` | 一括操作の項目（受け口 `adminBulkActions` の `"general"`）と、`BulkActionItems` の `onDone` に渡す再読み込み |
| `adjust` | `{ target, open(user), close, onAdjusted }`。`onAdjusted` は `AdminWalletAdjustModal` の `onSuccess` に渡す再読み込み |
| `manage` | `{ target, open(user), close }`（`AdminUserManageModal` 用） |
| `remove` | `{ target, request(user), cancel, confirm(), isDeleting }`。`confirm` = ソフトデリート → 成功トースト・閉じる・再読み込み / 失敗はエラートーストで開いたまま |
| `refresh` | `router.refresh()` の後に `onChanged?.()` |
| `columnOptions` | `createGeneralUserListColumns` に広げて渡す値（`canAdjustWallet` / `canManage` / `canMemo` / `isDeleting` / `onAdjust` / `onManage` / `onDelete`） |

`createGeneralUserListColumns({ ...columnOptions, editBasePath })` の列: ステータス・ロール・表示名・メールアドレス・登録日(認証方法は管理のモーダルの認証タブ: 資格の要約の loginIssuers)・（`canMemo` のとき）メモ・操作（ポイント操作 / 管理 か削除 / 編集 = `${editBasePath}/<id>/edit`）。

#### UserListHeader の並び替え

- `sortOptions?: { label, value }[]`: 既定 = `DEFAULT_USER_LIST_SORT_OPTIONS`（`constants/userListSort.ts`、型 `UserListSortOption` も同じ所。登録日順 `createdAt`・更新日順 `updatedAt`）
- `defaultSort?: string`: `?sortBy=` が無いときに選ばれている値（既定 `createdAt`）
- 選んだ値は `?sortBy=` に乗るだけ。並べるのは loader（上流は `utils/adminUserListQuery.ts` の `buildAdminUserListQuery` が `updatedAt` 以外を `createdAt` で並べる）。値を足した fork は自前の loader でその値を解釈し、`defaultSort` は loader の既定の並びと揃える

#### fork の例

`src/app/admin/(protected)/users/general/_components/GeneralUserListTable.tsx`（page.tsx の切り替えと Screen の置き換えは src/lib/screens/README.md）:

```tsx
"use client";

import { useMemo, useState } from "react";

import { BulkActionItems, DataTable, RecordSelectionTable, type DataTableColumn } from "@/lib/tableSuite";
import Dialog from "@/components/Overlays/Dialog";
import type { User } from "@/domains/core/user/entities";
import { AdminUserManageModal, createGeneralUserListColumns } from "@/domains/core/user/components/admin";
import { useGeneralUserListTable } from "@/domains/core/user/hooks/useGeneralUserListTable";
import AdminWalletAdjustModal from "@/domains/core/wallet/components/AdminWalletAdjustModal";
import { useGate } from "@/featureGate/client";

export function GeneralUserListTable({ users, coinBalanceMap }: { users: User[]; coinBalanceMap: Record<string, number> }) {
  const t = useGeneralUserListTable();
  // wallet のモーダルを読むファイルは自分で開閉を確かめる(下の注)
  const walletEnabled = useGate().enabled("wallet");
  const [historyUser, setHistoryUser] = useState<User | null>(null);

  const columns = useMemo(() => {
    const base = createGeneralUserListColumns({ ...t.columnOptions, editBasePath: "/admin/users/general" });
    const coin: DataTableColumn<User> = { header: "保有コイン", render: (u) => coinBalanceMap[u.id] ?? 0 };
    // 操作の列(最後)の前に差し込む
    return [...base.slice(0, -1), coin, base[base.length - 1]];
  }, [t.columnOptions, coinBalanceMap]);

  const table = t.selection.enabled ? (
    <RecordSelectionTable
      items={users}
      columns={columns}
      getKey={(u) => u.id}
      onRowClick={setHistoryUser}
      selectionBehavior={t.selection.behavior}
      selectionMode={t.selection.selectionMode}
      bulkActions={(selection) => <BulkActionItems items={t.bulkActions} selection={selection} onDone={t.onBulkDone} />}
    />
  ) : (
    <DataTable items={users} columns={columns} getKey={(u) => u.id} onRowClick={setHistoryUser} />
  );

  return (
    <>
      {table}
      {walletEnabled && t.canAdjustWallet ? (
        <AdminWalletAdjustModal open={Boolean(t.adjust.target)} user={t.adjust.target} onClose={t.adjust.close} onSuccess={t.adjust.onAdjusted} />
      ) : null}
      {t.canManage ? (
        <AdminUserManageModal open={Boolean(t.manage.target)} user={t.manage.target} onClose={t.manage.close} />
      ) : (
        <Dialog
          open={Boolean(t.remove.target)}
          onOpenChange={(open) => !open && t.remove.cancel()}
          title="ユーザー削除"
          description={`${t.remove.target?.name ?? "このユーザー"} を削除します。`}
          confirmLabel="削除する"
          cancelLabel="キャンセル"
          onConfirm={t.remove.confirm}
          confirmDisabled={t.remove.isDeleting}
          confirmVariant="destructive"
        />
      )}
      {/* historyUser で自前のモーダルを開く */}
    </>
  );
}
```

ヘッダーに並び替えを足す（loader 側で `coinBalance` を解釈する）:

```tsx
import UserListHeader from "@/domains/core/user/components/common/UserListHeader";
import { DEFAULT_USER_LIST_SORT_OPTIONS } from "@/domains/core/user/constants/userListSort"; // "use client" の外: server component でも広げられる

const SORT_OPTIONS = [...DEFAULT_USER_LIST_SORT_OPTIONS, { label: "保有コイン順", value: "coinBalance" }];
// <UserListHeader {...props} sortOptions={SORT_OPTIONS} />
```

- wallet の部品（`AdminWalletAdjustModal`）を import するファイルの中の `useGate().enabled("wallet")`: `canAdjustWallet` も同じ gate を含むが、featureGate の依存の検査は import するファイルの字面だけを見るので、フックの中の確認は数えない（src/featureGate/Internals.md「依存の検査」の 2）。wallet を必ず使う fork は代わりに `required/wallet.ts` でもよい（同 5）
- 上流の `GeneralUserList` / `GeneralUserListTable` / `UserListHeader` の props は変わらない（足したものは省略できる）
- 回帰: `pnpm test src/domains/core/user`（`hooks/useGeneralUserListTable.test.tsx`・`components/admin/GeneralUserList/columns.test.tsx`・`components/common/UserListHeader.test.tsx`）

## API

利用者の列・型・口の契約は `API.md`(この README の API を分けた文書)。

## Extension

- マイページのアカウントの項目・マイページのメニュー・利用者の節目(拡張点 userLifecycle)・登録の完了のメール: `Extension.md`(この README の Extension を分けた文書)
- 提供元のアカウント(拡張点 userProviderAccount、0〜1 個、上流は auth): 項目の型 `UserProviderAccountItem`(`types/providerAccount.ts`: `create` / `remove` / `setPassword` / `setLoginEmail` / `settle`、意図の手がかり `UserProviderAccountIntent`)。読み手 `services/server/creation/console/providerAccount.ts`(Overview「他のドメインから users を書く」)
- 管理のユーザー管理モーダルのタブ: `Extension.md`「管理のユーザー管理モーダルのタブ(拡張点 userAdminManageTabs)」
- 表示名の予約名: `Extension.md`「表示名の予約名プロバイダ(拡張点 userReservedNames)」
- 管理一覧の一括操作: 受け口 `adminBulkActions/`(Usage「一括更新」)
- ロールの上書き: `<JSON の名前>.override.ts`(Usage「ロールを足す」)
- 記録の宛先 `plugs/recordTargets/users.ts`(鍵 `user.users`、D192・D217): 利用者の一覧で選んだ利用者 → 本人(1 人 1 件、記録から埋める値なし、無い・削除済みは飛ばす)。上流は送れる連絡定義 `messages` が空。fork は隣の `users.override.ts`(`export const recordTargetOverride = { messages: [...] } satisfies MessageRecordTargetOverride`)で並べるか、自分のドメインに項目を置く。並べる連絡定義は `adminTargets` に `records` を持つこと(`pnpm generate registry` が止める)。型と集め方: src/lib/messaging/README.md「記録の宛先」

## Internals

仕組みは `Internals.md`(この README の Internals を分けた文書)。

## Verification

- `pnpm test src/domains/core/user`(マイページのメニュー・アバター・一般ユーザー一覧・管理モーダル)
- 表示名の判定: `pnpm test src/domains/core/user/services/server/helpers/nameAvailability.test.ts`(DB 不要な判定だけ。同時実行の直列化と SQL の判定スコープは対象外)
- 身元を持たない利用者の作り手: `pnpm test src/domains/core/user/services/server/creation/createIdentitylessUser.test.ts`
- 登録の完了のメールの文面: `pnpm test src/domains/core/user/messages`

## Related

- `src/domains/core/userProfile/` — ロール別プロフィール
- `src/registry/schemaRegistry.ts` — Drizzle スキーマの登録 / `src/lib/drizzle/` — Drizzle の設定
- auth: [auth README](../auth/README.md)(ログイン・登録・セッション)
- IP の記録: [userLoginEvent README](../userLoginEvent/README.md)
- ファイル: [storageObject README](../storageObject/README.md)
