# user — API

## Overview

user の README の API を分けた文書。列・型・スキーマと、公開の口の契約を持つ。使い方は `README.md`、仕組みは `Internals.md`。

## API

### ユーザーテーブルの列

列は `entities/drizzle.ts` の `UserTable` が正。注意の要る列:

- `signupIp`: 登録時 IP（referral / 管理画面が参照）
- `metadata`: JSONB。`loginHistory`（直近ログイン履歴）等を格納

- 秘匿カラム（localPassword、02-10 まで作り手が書く古い列）: `entities/drizzle.ts` の `defineHiddenColumns(UserTable, ["localPassword"])` 宣言により、`userService`（createCrudService）の全戻り値・他ドメインの `withRelations` 展開で 常に null 化 され、API レスポンスに乗ることはない。秘匿カラムつきで読むのは `services/server/finders/findByIdWithSecrets.ts`（ID 指定・削除済み含む）と `finders/listActiveByEmail.ts`（同じメールの論理削除されていない行、auth の自前のログインが自前の身元を持つ行を選ぶ）・`finders/listActiveByNormalizedEmail.ts`（正規化したメール = `lower(normalize(btrim(email), NFC))` で比べた同じ行、退会済みも返す。auth の重複の確かめが読む。02-10 の小文字そろえまで索引は無い）だけ。ハッシュの正は auth のパスワードの資格の表で、ここの列は読まない。`localCredentials.ts` は口 auth の local の store が呼ぶ書き込みだけ（メール・電話・古い列 local_password を、自前の身元の subject = provider_uid の行へ）。仕組みの詳細は `src/lib/crud/README.md` の hiddenColumns 節を参照。

- 更新の入口: `userService.update(id, data)` = 認可済みの呼び手用（汎用 API は管理者限定、サーバー内の処理。管理者のスキーマで検証し、セッションは読まない）。`userService.updateSelf(actor, data)` = 本人用（`actor` は route の `ctx.user`。本人のスキーマ、非管理者のローカル認証は 400）。
  - どちらも status とパスワードは書かない: data に `status` があると 400（状態は `changeStatus` / `withdrawUser` / `pauseUser` / `reactivateUser`。README「他のドメインから users を書く」）。

- 状態とセッションの境界の入口（他のドメイン用。シグネチャ）:
  - `pauseUser({ userId, fromStatus, tx? }) → User` / `reactivateUser({ userId, fromStatus, tx? }) → User`: 状態と遷移の履歴を節目の TX で書く（tx 省略 = ここで開く）
  - `invalidateSessionBoundary(userId, tx?) → Date`: `sessions_invalidated_at` と `updated_at` を今にする

- 検証の失敗: スキーマが書いた文はそのまま返し、Zod の既定の文（"Invalid url" など）は `src/domains/core/user/config.ts の updateValidation` の固定文に置き換える。失敗した項目の path と code だけを server にログ（値は出さない）。

- パスワード: `update` / `updateSelf` は書かない（`newPassword` / `localPassword` が来ると 400）。管理者による設定は auth の `setAccountPassword`（`POST /api/admin/user/[userId]/password`、[auth API.md](../auth/API.md)）が保存先（local = 自前の資格・email = 提供元）へ振り分け、ロックアウトの数のリセットと全セッション失効までする

- IP データの所在に注意: ログイン / サインアップの IP は `signupIp` 列・`metadata.loginHistory` (JSONB)・専用テーブル `user_login_events` の 3 か所に併存する
  - IP の検索の口は [`userLoginEvent` ドメイン](../userLoginEvent/README.md) の `countDistinctUsersByIp` / `findUsersBySameIp` / `findUsersBySubnet`、端末受け渡しの検出は `findSessionHandoffsByUser` / `findSessionHandoffsByIp`。明示ログアウト (logout / pause / withdraw) も同テーブルに `logout` 行として入る。併存の理由と移行方針は同 README を参照。

### Enum

**user_role:**
```
admin, user, editor, debugger, contributor, ...（並びは extensions/roles.ts）
```

**user_provider_type:** 値は `constants/provider.ts` の `USER_PROVIDER_TYPES`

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
| `UserUpdateByAdminSchema` | 管理者による更新用（status は含まない） |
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

### 身元つきの利用者の書き手(createIdentityUser)

身元 `(providerType, providerUid)` つきの利用者を引く・作る user の書き手。**呼ぶのは auth の `createWithIdentity` だけ**（D15(a)）。
fork の新しい認証手段・管理画面の作成は auth の公開の口 `createWithIdentity({ identity: { issuer, subject } } | { account })` を呼ぶ（発行元 → providerType の読み替えは auth の中、
[auth API「身元の公開の口」](../auth/API.md#身元の公開の口createwithidentityfindbyidentitylistbyissuer)）。providerType を取るのは今の users の列のためで、K3（身元の表）で形が変わる。
身元の無い利用者（デモ・シミュレーター・管理画面で作るだけ）は通らない（下の `createIdentitylessUser`）。

```ts
import { userService } from "@/domains/core/user/services/server/userService";

// auth の createWithIdentity の中（ほかの呼び手は createWithIdentity を使う）
const { user, isNewUser, isRejoin } = await userService.createIdentityUser({
  providerType,             // auth が発行元から読み替えた USER_PROVIDER_TYPES の値
  providerUid: lineUserId,  // プロバイダー側の利用者 ID
  email,                    // 提供元のアカウントを作った時のメール（外部の身元は省略 = null）
  displayName,              // プロバイダーの表示名（名前の規則を通す）
  ip,                       // signupIp とログインの記録 signup（省略可）
  role,                     // 必須（既定のロールは auth の createWithIdentity が決める。assertRoleEnabled）
  tx,                       // 呼び手の tx（省略 = 自分で 1 つ開く）
});
```

| 見つかった行 | すること | 戻り値 |
|------|------|------|
| なし | 新規作成: `active`・`email`（省略 = null）・`isDemo` false・`signupIp` → 状態の履歴 `null → active`（`signup_activate`）→ 監査 `user.registered` → 一番外のコミットの後にログインの記録 `signup`（queueAfterCommit。呼び手が tx を渡しても失わない） | `isNewUser: true` |
| `pending` | 本登録と同じく `active` に（状態の履歴 `signup_activate`・監査 `user.registered`） | `isNewUser: false` |
| `withdrawn` | 上流の再登録の規則で `active` に（`signupIp`・状態の履歴 `signup_activate`・監査 `user.rejoined`・ログインの記録 `signup`） | `isRejoin: true` |
| その他（`active`・`inactive`・`suspended`・`security_locked` など） | 何も変えずに返す（判断は `establishSession` の状態の分岐） | `isNewUser: false` |

- 名前: `sanitizeUserName(displayName)`、空なら既定名 `PROVIDER_USER_DEFAULT_NAME`（「ユーザー」）。`userConfig.name.unique.enabled` のとき
  `lockUserName` の後に使用中（予約名を含む）か見て、使用中なら `findAvailableSuffixedUserName`（「名前_2」…）。無効のときはそのまま（他の作成の道と同じ規則）
- tx: 書き込み（引く・名前・作成または有効化・状態の履歴・監査）は 1 つの tx の中の savepoint で行う。呼び手の tx を渡せばそこで一緒に確定・巻き戻しする
- 同時に 2 回来て `(provider_type, provider_uid)` の unique 違反になったら savepoint だけ巻き戻して引き直し、既存として返す（他の DB エラーはそのまま）
- 戻り値の `user` は公開の列だけ（`localPassword` は含まない）
- 退会者を断るのは呼び手（呼ぶ前に auth の `findByIdentity` で状態を見て、`createWithIdentity` を呼ばない）
- 入れない物: 招待コード・流入の記録・プロフィール（呼び手がこの後に行う）。提供元のアカウントは作らない（作るのは auth の `createWithIdentity` の `account`）
- テスト: `pnpm test src/domains/core/user/services/server/registration/createIdentityUser.test.ts`

### 身元を持たない利用者の作り手(createIdentitylessUser)

ログインの身元を持たない利用者を作る user の公開の作り手（D15(a)）。デモ・シミュレーター（自前の行でパスワードなし、例 `"simulator:<uuid>"`）・管理の側だけの記録など。
身元つき（ログインできる利用者）は auth の `createWithIdentity`。ここは auth も提供元も呼ばない。

```ts
import { userService } from "@/domains/core/user/services/server/userService";

const user = await userService.createIdentitylessUser({
  name,                          // 名前の規則(withUserNameGuard)を通す
  role,                          // 省略 = "user"(assertRoleEnabled)
  providerType: "local",         // "local"(自前の行、パスワードなし) | "custom"(アプリが決めた id の行)
  providerUid: `simulator:${id}`,// providerType の中で一意(同じ行があれば 409)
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
