# authBackend — 認証の口

## Overview

- 認証の口(鍵 `auth`)の持ち主。一般の利用者の「自社の資格」(メールとパスワード・メールリンク)を誰が持つかを選ぶ点 `auth`(サーバーの側)と、その実装 `local`(自前)・`firebase` を持つ
- 外部の提供元でのログイン(Google・LINE 等)はこの口の物ではない(loginMethods の物)。Firebase・Supabase の中の外部ログインの機能は使わない
- ドメイン認証(`src/domains/core/auth`)とは別物: 身元と資格の表・ロック・監査・通知・状態の分岐・セッションはドメイン、提供元の操作だけがこの lib
- `@/domains` も `@/config` も読まない。自前の資格の読み書きは呼び手が `bind(store)` で渡す(lib は DB を持たない)
- 自前の操作 `createLocalAuthOperations` は選択に依らずいつも出す(firebase を選んだリポでも管理者は自前のパスワードで入る)
- ハッシュは `src/lib/passwordHash`
- 使う時の決まりは札 .claude/rules/items/lib/authBackend.md にある

## Usage

### 選んだ実装の操作を呼ぶ

```ts
import { getAuthAdapter } from "@/lib/authBackend/server";

// store = 自前の資格の読み書き(呼び手の表・TX に束ねる)。store を読まない実装(firebase)は使わない
const auth = getAuthAdapter().bind(store);
const { accountId } = await auth.createAccount({ email, password, displayName });
const verified = await auth.verifyCredential({ kind: "idToken", token }); // firebase
```

### 選択に依らず自前で照合する

```ts
import { createLocalAuthOperations } from "@/lib/authBackend/server";

const local = createLocalAuthOperations(store);
const verified = await local.verifyCredential({ kind: "password", email, password });
```

### 実装を選ぶ

- 選択表 `backend-selection.json` の `auth`。書くのは `pnpm workflow backend-selection set auth <local | firebase>` だけ(手で書かない)。鍵が無いリポは `fill` が `firebase` を書く(compat fixed)
- 生成物 `./extensions/auth.ts` が選んだ 1 項目の `adapter` だけを読む(`pnpm generate extensions`)

### テストで fake を入れる

```ts
import { setAuthAdapterOverride } from "@/lib/authBackend/server";

setAuthAdapterOverride(fakeAuthAdapter);
// …
setAuthAdapterOverride(null); // 既定に戻す
```

### 契約テスト

```ts
import { authContract, createMemoryCredentialStore } from "@/lib/authBackend/node";

const report = await authContract.run(myAuthAdapter);
// report.results = [{ name, status: "pass" | "fail" | "skipped", reason? }]
```

## API

- `AuthAdapter` = `BackendAdapter & { bind(store: LocalCredentialStore): AuthOperations }`: 実装の形(`plugs/auth/<名前>.ts` の `export const adapter`)。`bind` が呼び手から資格の読み書きを受け取るただ 1 つの道
- `AuthOperations`(語 = 能力の名前 `auth.<語>`)
  - `createAccount({ email, password, displayName? })` → `{ accountId }`(同じメールは `AuthAccountExistsError`)
  - `updateAccount(accountId, { email?, password?, displayName?, phoneNumber?, disabled? })`(渡した欄だけ変える。`phoneNumber: null` = 外す。在らなければ `AuthAccountNotFoundError`)
  - `deleteAccount(accountId)`(在らなくても成功)
  - `getAccount(accountId)` / `findAccountByEmail(email)` → `AuthAccount | null`
  - `verifyCredential({ kind: "idToken", token } | { kind: "password", email, password })` → `VerifiedCredential`(通らなければ `AuthCredentialRejectedError`)
  - `revokeSessions(accountId)`: 提供元の側のログインの失効(アプリのセッションの失効は呼び手)
  - `createEmailLink({ kind: "signIn" | "passwordReset" | "changeEmail", email, newEmail?, continueUrl })` → URL(送るのは呼び手)
- `AuthAccount` = `{ accountId, email, phoneNumber, disabled }`、`VerifiedCredential` = `{ accountId, email, phoneNumber, authTime }`(authTime = 提供元でログインした秒、無ければ null)
- `LocalCredentialStore` = `findByEmail` / `findById` / `create`(accountId を決めて返す)/ `update` / `delete`、記録 `LocalCredentialRecord` = `{ accountId, email, passwordHash, displayName, phoneNumber, disabled }`
- 誤り(事実だけ。利用者への文言と状態コードは呼び手が決める): `AuthAccountExistsError`(`field`: email | phoneNumber)・`AuthAccountNotFoundError`・`AuthCredentialRejectedError`・`AuthOperationUnsupportedError`(`implementation`・`operation`)
- 実装ごとの扱い

| 実装 | 資格 | createEmailLink | revokeSessions | 課金 | env |
| --- | --- | --- | --- | --- | --- |
| local | password | 扱わない | 何もしない | none | 無し |
| firebase | idToken(失効・無効化も拒む) | 扱う | リフレッシュトークンの失効 | mau | MY_SERVICE_ACCOUNT_KEY |

- `authBackendStatus`(`BackendStatus`): 選んだ名前と `isConfigured` だけ。生成物 `src/wiring/startup.ts` の起動時の知らせが読む
- `getAuthAdapter()` / `setAuthAdapterOverride(adapter | null)`: 選んだ実装・差し替え口(`createBackendOverride`)
- 入口: `./server`(上のすべて)・`./points`(型だけ)・`./node`(`authContract`・`createMemoryCredentialStore`)

## Extension

- 実装を足す: 自分の lib の `plugs/auth/<名前>.ts` に字面の `declaration`(provides = 扱う語だけ)と `adapter` を書き、`authContract` をテストから流す。扱わない操作・資格は `AuthOperationUnsupportedError` を投げる
- 選ぶ点の宣言は `extensionPoints.ts`(`select.port: "auth"`、任意でない口)

## Internals

- firebase の操作は `firebase/operations.ts` の `createFirebaseAuthOperations(getAuth)`。Auth は呼ぶ時に得る(未設定なら `FirebaseNotConfiguredError` を素通し)。Firebase の誤りの名前(`auth/…`)だけを口の誤りに写し、通信の障害はそのまま投げる
- 電話番号を外す時は phone のプロバイダーも外す(`phoneNumber: null` と `providersToUnlink` は同時に渡せないので 2 回に分ける)
- local の照合は在らない・未設定・無効化を同じ拒否にする(どれかを外に漏らさない)

## Verification

- `pnpm test src/lib/authBackend/contract.test.ts`(契約を local(記憶の store)と firebase(偽の Admin Auth)に流す)
