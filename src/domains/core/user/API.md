# user — API

## Overview

user の README の API を分けた文書。列・型・スキーマと、公開の口の契約を持つ。使い方は `README.md`、仕組みは `Internals.md`。

## API

### ユーザーテーブルの列

列は `entities/drizzle.ts` の `UserTable` が正。注意の要る列:

- `signupIp`: 登録時 IP（referral / 管理画面が参照）
- `metadata`: JSONB。`loginHistory`（直近ログイン履歴）等を格納

- 秘匿カラムは無い: パスワードのハッシュとロックの数は auth のパスワードの資格の表（`auth_password_credentials`、D97）。メールで引くのは `finders/listActiveByEmail.ts`（論理削除されていない行、auth の自前のログインが自前の身元を持つ行を選ぶ）・`finders/listActiveByNormalizedEmail.ts`（退会済みも返す、論理削除は飛ばす。auth のパスワードの再設定が読む）・`finders/listBySameMailbox.ts`（論理削除の行も。Gmail は点違いの行も、ほかはぴったり同じ行 = `users_email_uq` が数える行。auth の重複・メールの変更の確かめが読む）。`localCredentials.ts` は口 auth の local の store が呼ぶ書き込みだけ（メールを、自前の身元の利用者の id の行へ）。

- メール（D73 D91 (a)）: 保存する形は `normalizeEmail`（前後の空白・NFC・小文字。スキーマの `email` が書く前にそろえる）。1 メール 1 アカウント = 部分一意 `users_email_uq`（メールの在る行の全部、退会・論理削除の行も。アドレスを空けるのは物理削除だけ）。書く前の確かめと書いた時のぶつかりは `helpers/emailMatch.ts`（`assertEmailFree`・`withEmailUnique`）で同じ 409「同じメールアドレスのユーザーが既に存在します」
  - Gmail の点違い（D178）: 同じ箱かは `@/utils/gmailMailbox`、DB の条件は `helpers/emailMatch.ts` の `sameGmailMailbox`、索引は `users_gmail_mailbox_idx`（一意ではない: 前からある点違いの組はそのまま）。管理画面の作成・編集は今まで通りぴったり同じアドレスだけを断る

- 電話番号: 保存する形は `normalizePhoneNumber`（`PhoneNumberSchema` が受けた時にそろえる）。書く前の確かめは `helpers/assertPhoneAvailability.ts`（前の形で保存した行・退会・論理削除の行にも当たる。409「この電話番号は既に使用されています」）。退会で空く決まりは [Internals.md「電話番号」](./Internals.md#電話番号)

- 更新の入口: `userService.update(id, data)` = 認可済みの呼び手用（汎用 API は管理者限定、サーバー内の処理。管理者のスキーマで検証し、セッションは読まない）。`userService.updateSelf(actor, data)` = 本人用（`actor` は route の `ctx.user`。本人のスキーマ = 管理者専用の項目は落とす。管理者が自分を直す時は管理者のスキーマ。パスワードの持ち方では分けない）。
  - どちらも status とパスワードは書かない: data に `status` があると 400（状態は `changeStatus` / `withdrawUser` / `pauseUser` / `reactivateUser`。README「他のドメインから users を書く」）。
  - ロールも書かない: 管理者のスキーマの更新（`update`・管理者本人の `updateSelf`）は、今と違う `role` があると 400、同じ値なら通す（ロールを変えるのは `changeRole`）。一般の利用者の `updateSelf` は今までどおり落とす。

- 状態とセッションの境界の入口（他のドメイン用。シグネチャ）:
  - `pauseUser({ userId, fromStatus, tx? }) → User` / `reactivateUser({ userId, fromStatus, tx? }) → User`: 状態と遷移の履歴を節目の TX で書く（tx 省略 = ここで開く）
  - `invalidateSessionBoundary(userId, tx?) → Date`: `sessions_invalidated_at` と `updated_at` を今にする

- 他人の行いで付く物の受け取り手(他のドメイン用): `grantBlockOf(userId, tx?) → "missing" | "deleted" | "withdrawn" | "banned" | null`(`finders/grantBlockOf.ts`、D390)。null = 付けてよい。行が無い・論理削除・退会・永久追放は付けない、処分保留・セキュリティロック・休会・仮登録は付ける(一時の状態)。読み手は紹介の報酬(referralReward の fulfillReward)・クーポンの発行者への報酬(couponAttributionReward の grant): 理由を報酬の行に残して付けない

- 検証の失敗: スキーマが書いた文はそのまま返し、Zod の既定の文（"Invalid url" など）は `src/domains/core/user/config.ts の updateValidation` の固定文に置き換える。失敗した項目の path と code だけを server にログ（値は出さない）。

- パスワード: `update` / `updateSelf` は書かない（`newPassword` / `password` が来ると 400）。管理者による設定は auth の `setAccountPassword`（`POST /api/admin/user/[userId]/password`、[auth API.md](../auth/API.md)）が保存先（自前の資格か、選んだ実装のアカウント）を身元で決め、ロックアウトの数のリセットと全セッション失効までする
- ログインの失敗のロック: `userService.lockForSecurity({ userId, fromStatus, failedLoginCount: { before, after } }) → boolean`(auth の `localLogin` だけが呼ぶ)。状態が `fromStatus` のままの時だけ `security_locked` に移し、履歴(trigger `security_lockout`)・節目 statusChanged・監査 `auth.account.locked_permanent` を残す。移した時だけ true(同時に呼ばれても 1 回)。いつ移すかは auth が決める

- IP データの所在に注意: ログイン / サインアップの IP は `signupIp` 列・`metadata.loginHistory` (JSONB)・専用テーブル `user_login_events` の 3 か所に併存する
  - IP の検索の口は [`userLoginEvent` ドメイン](../userLoginEvent/README.md) の `countDistinctUsersByIp` / `findUsersBySameIp` / `findUsersBySubnet`、端末受け渡しの検出は `findSessionHandoffsByUser` / `findSessionHandoffsByIp`。明示ログアウト (logout / pause / withdraw) も同テーブルに `logout` 行として入る。併存の理由と移行方針は同 README を参照。

### Enum

**user_role:**
```
admin, user, editor, debugger, contributor, ...（並びは extensions/roles.ts）
```

**user_status:**
```
pending, active, inactive, suspended, banned, security_locked, withdrawn
```

定義元は `constants/status.ts` の `USER_STATUSES`（意味は [ユーザーステータス](./README.md#ユーザーステータス) を参照）。

### ロールの JSON(`<id>.role.json`)

1 ロール 1 ファイル `<id>.role.json`（core ロール = `coreRoles/` の admin・user・debugger の 3 つ、削除・無効化は不可。追加ロール = `roles/`）。

- `pnpm generate role -- --delete`・`pnpm generate role -- --toggle` は core ロールで止まる。`roles/` に core と同じ ID、`coreRoles/` に 3 つ以外のファイル、`isCore` を書いた JSON は `pnpm generate role` と forge の事前検査で止まる
- fork が core ロールで変えられるのは `label`・`hasProfile` だけ（`coreRoles/<id>.role.override.ts`、`src/domains/core/userProfile/README.md`「fork の上書き」）

**{role}.role.json の構造:**
```json
{
  "id": "contributor",
  "label": "投稿者",
  "category": "user",
  "description": "コンテンツを投稿できる",
  "hasProfile": true
}
```

| フィールド | 説明 |
|-----------|------|
| `id` | ロール識別子（DB に保存される値） |
| `label` | UI 表示名 |
| `category` | `"admin"` or `"user"`（管理画面での分類） |
| `description` | 説明文 |
| `hasProfile` | プロフィールテーブルを持つか |

### バリデーションスキーマ

`entities/schema.ts` で Zod スキーマを定義。

| スキーマ | 用途 |
|---------|------|
| `UserCoreSchema` | 全フィールドの基本スキーマ |
| `UserOptionalSchema` | 更新用（フィールドをオプショナル化） |
| `UserUpdateByAdminSchema` | 管理者による更新用（status・role は含まない） |
| `UserSelfUpdateSchema` | ユーザー自身による更新用 |

### 表示名のスキーマ

`users.name` の仕様。マイページ等の UI ラベルでは「ユーザー名」、コード・スキーマ上は「表示名 (display name)」
と呼んでいるが同一フィールドを指す。「ユーザー名の重複禁止」を検討している場合はこのセクションが該当する。

設定: `src/domains/core/user/config.ts の name`（`userConfig.name`）

共有スキーマ `entities/userName.ts` を全書き込み経路（サインアップ・本登録・マイページ・管理画面）で使用する。
デモユーザーの作成経路（`createDemoUser` / `createGuestDemoUser` / シードの `seedCreate`(`services/server/creation/seedCreate.ts`。シード `seed.ts` が呼び、デモの利用者だけを作る)）は
`isDemo = true` で一意性の判定スコープ外のため、一意性ガードを通さない（意図した設計）。

| スキーマ | 用途 |
|---------|------|
| `UserNameSchema` | 必須の経路（サインアップ `RegistrationSchema`、本登録 `UserActivationSchema`） |
| `UserNameNullishSchema` | エンティティ側の任意フィールド（`UserCoreSchema.name`。空文字は null に正規化） |
| `UserNameFormSchema` | react-hook-form 用（空文字 = クリアを許容、文字列のまま検証） |

ルール: trim + `maxLength`（既定 30、設定で調整）+ 制御文字/改行/ゼロ幅文字の拒否。
表示名のルールを変える場合は `userName.ts` だけを変更すれば全経路に反映される。

外から来た名前（サインインプロバイダーの表示名など）を表示名にするときは `sanitizeUserName(raw)` で整える
（使用できない文字の除去 + trim + `maxLength` で切る。空文字になりうる。一意性は見ない。保存側の `withUserNameGuard` が見る）。

### 状態の一括変更の口

- `userService.bulkChangeStatus({ userIds, newStatus, reason, onlyFrom?, dryRun })` → `{ changed, skipped: [{ userId, why }], failed: [{ userId, error }] }`(README Usage「状態をまとめて変える」)

### 本登録フォームの送信の書き手(createSignupUser)

本登録フォームの送信で利用者を作る・退会者を戻す user の書き手(D41 D77)。**呼ぶのは auth の `createWithIdentity` だけ**（D15(a)、呼び手は auth の本登録の送信 `signup/submit.ts`）。
仮の行(`pending`)は作らない。身元・login の許可・パスワードの資格は auth が同じ TX で書く([auth API「身元の公開の口」](../auth/API.md#身元の公開の口createwithidentityfindbyidentitylistbyissuer))。
身元の無い利用者（デモ・シミュレーター・管理画面で作るだけ）は通らない（下の `createIdentitylessUser`）。

```ts
// auth の createWithIdentity の中
const { user, isNewUser, isRejoin } = await userService.createSignupUser({
  email,                    // 確かめたメール(@/utils/normalizeEmail で正規化済み)
  name,                     // フォームの表示名(名前の規則 withUserNameGuard、使用中は 409)
  role,                     // 必須（既定のロールは auth が決める。assertRoleEnabled）
  existingUserId,           // 戻す利用者(退会者・古い仮の行)。省略 = 新規
  signup: { entry, method },// 登録の券の入口と本人確認の方法(節目 created)
  ip,                       // signupIp とログインの記録 signup（省略可）
  tx,                       // 呼び手の tx（一番外は withAfterCommit、@/lib/drizzle）
});
```

| 場合 | すること | 戻り値 |
|------|------|------|
| 新規 | `active`・`email`・`isDemo` false・`signupIp` → 状態の履歴 `null → active`(`signup_activate`)→ 節目 `created`(via `signup`、`signup: { entry, method }`)→ 監査 `user.registered` | `isNewUser: true` |
| 戻り(`withdrawn`) | 同じ users.id を `active` に(フォームの名前・メール・ロール、`deletedAt` null、`signupIp`)→ 状態の履歴 `withdrawn → active`(節目 `statusChanged`)→ 監査 `user.rejoined` | `isRejoin: true` |
| 戻り(古い仮の行 `pending`) | 同じく `active` に → 監査 `user.registered` | `isNewUser: false` |
| 戻せない状態 | 409 | - |

- 戻りの行は TX の中で `FOR UPDATE` で押さえて読む(同じ人の 2 つの送信は 1 つだけ通る)。メールのぶつかりは 409(新規 = `withEmailUnique`、戻り = `userBase.update` の crud の 409)
- どちらも一番外のコミットの後にログインの記録 `signup`(queueAfterCommit)
- 入れない物: 招待コード・流入の記録・プロフィール・登録完了のメール(auth の送信がコミットの後に。メールは `userService.sendRegistrationCompleteMail`)
- 退会者を断るのは auth(`withdrawn` の 1 か所の判断)

### 身元を持たない利用者の作り手(createIdentitylessUser)

ログインの身元を持たない利用者を作る user の公開の作り手（D15(a)）。デモ・シミュレーター（パスワードなし）・管理の側だけの記録など。行を指すのは返す行の `id` だけ（呼び手が自分の id と結ぶなら、呼び手のドメインの表に持つ）。
身元つき（ログインできる利用者）は auth の `createWithIdentity`。ここは auth も提供元も呼ばない。

```ts
import { userService } from "@/domains/core/user/services/server/userService";

const user = await userService.createIdentitylessUser({
  name,                          // 名前の規則(withUserNameGuard)を通す
  role,                          // 省略 = "user"(assertRoleEnabled)
  isDemo,                        // 省略 = false
  via: "admin",                  // "demo" | "seed" | "admin"(節目 created の via。管理画面から作るシミュレーターの行は "admin")
  tx,                            // 呼び手の節目の TX(省略 = 自分で 1 つ開く)
});
```

- 1 つの節目の TX で: 名前の規則の中で行(`active`・`email` null・パスワードなし)→ 状態の履歴 `null → active`(きっかけ: demo・seed = `demo_create`、admin = `admin_create`)→ 節目 `created`(via)→ 監査 `user.created`(after に via)
- 既存の作り手(`createGuestDemoUser`・`seedCreate`)はこれを通らない: ゲストは全員「デモユーザー」で名前の規則を通さず、監査も残さない(載せると名前の一意が有効なリポで 409・ゲストのログインごとに監査が増える)
- テスト: `pnpm test src/domains/core/user/services/server/creation/createIdentitylessUser.test.ts`

### 名前の公開の部品

利用者を作る・名前を書く処理は普通 auth の `createWithIdentity`（身元つき）や `userService` の作成・更新。名前を自分で扱うときの部品（どれも公開）:

| 部品 | 場所 | すること |
|------|------|------|
| `sanitizeUserName(raw)` | `entities/userName.ts` | 外から来た名前から使えない文字を除き、前後の空白を削り、`maxLength` に収める（空になり得る。一意性は見ない） |
| `lockUserName(executor, name)` | `services/server/helpers/nameAvailability.ts` | 正規化名の advisory lock を tx の終わりまで取る（同名の同時書き込みを直列化。executor は tx） |
| `isUserNameTaken(name, { excludeUserId?, executor? })` | 同上 | 使用中か（削除済み・デモは占有しない、予約名を含む） |
| `findAvailableSuffixedUserName(name, { executor?, reserved?, lockCandidates? })` | 同上 | 「名前_2」… の空き名を探す（`lockCandidates: true` で候補もロック） |
| `isUserNamesTaken(names[])` | 同上 | 一括の判定（使用中の入力文字列の Set。単一クエリ、判定条件は `isUserNameTaken` と同じ） |
| `withUserNameGuard({ name, excludeUserId? }, write)` | 同上 | 判定と書き込みを 1 つの tx で（使用中なら 409）。`unique.enabled` が false なら判定せず書く |

### ステータス遷移履歴の表(user_status_histories)

| カラム | 型 | 説明 |
|--------|-----|------|
| `user_id` | uuid FK(users, cascade) | 対象ユーザー |
| `from_status` | user_status \| null | 遷移前。新規作成（INSERT）は null |
| `to_status` | user_status | 遷移後 |
| `trigger` | text | 遷移のきっかけ（語彙: `entities/model.ts` の `UserStatusTransitionTrigger`） |
| `changed_at` | timestamptz | 遷移日時 |

trigger 語彙: `self_withdraw` / `self_pause` / `self_reactivate` / `signup_pre_register` / `signup_activate` / `admin_change_status` / `admin_soft_delete` / `admin_restore` / `admin_create` / `demo_create` / `security_lockout`
