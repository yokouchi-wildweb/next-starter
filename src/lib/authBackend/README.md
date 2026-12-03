# authBackend — 認証の口

## Overview

- 認証の口(鍵 `auth`)の持ち主。一般の利用者の「自社の資格」(メールとパスワード・メールリンク)を誰が持つかを選ぶ点を 2 つ持つ
  - `auth`(サーバーの側): アカウントの作成・変更・照合・メールリンクの発行
  - `authClient`(画面の側): ログイン・ログアウト・ログインの監視・トークン・確認のコード・メールリンクでのログイン・パスワードの変更・電話番号の確認
  - どちらも同じ口の点なので、選択表の `auth` 1 つが両方の点で同じ名前の実装(`local`・`firebase`)を選ぶ
- 外部の提供元(LINE・X・Google 等)でのログインとつなぐ用途(通知・API)とその開始(OAuth)はこの口の物ではない。同じ lib の増設点 `connectionProviders` の項目だけを通る(D106。`loginMethods` を作り直した物)。Firebase・Supabase の中の外部ログインの機能は使わない
  - `connectionProviders` は選ぶ点とは別: 選択表に依らず、どの実装を選んだリポでも項目を並べる。項目は提供元と話すだけで DB を持たない(身元・用途の許可・鍵の書き込み・利用者の作成・セッションはドメイン認証)。上流の項目は `line`(lib line)・`x`(lib x)・`google`(lib google)
- ドメイン認証(`src/domains/core/auth`)とは別物: 身元と資格の表・ロック・監査・通知・状態の分岐・セッションはドメイン、提供元の操作だけがこの lib
- `@/domains` も `@/config` も読まない。呼び手の物は bind で渡す: サーバーは自前の資格の読み書き `bind(store)`(lib は DB を持たない)、画面はアプリのセッションの操作 `bind(app)`(lib はアプリのルートを知らない)
- 自前の操作 `createLocalAuthOperations` は選択に依らずいつも出す(firebase を選んだリポでも管理者は自前のパスワードで入る)
- ハッシュは `src/lib/passwordHash`
- 使う時の決まりは札 .claude/rules/items/lib/authBackend.md にある

## Usage

### サーバー: 選んだ実装の操作を呼ぶ

```ts
import { getAuthAdapter } from "@/lib/authBackend/server";

// store = 自前の資格の読み書き(呼び手の表・TX に束ねる)。store を読まない実装(firebase)は使わない
const auth = getAuthAdapter().bind(store);
const { accountId } = await auth.createAccount({ email, password, displayName });
const verified = await auth.verifyCredential({ kind: "idToken", token }); // firebase
```

### サーバー: 選択に依らず自前で照合する

```ts
import { createLocalAuthOperations } from "@/lib/authBackend/server";

const local = createLocalAuthOperations(store);
const verified = await local.verifyCredential({ kind: "password", email, password });
```

### 画面: 選んだ実装の操作を呼ぶ

```ts
import { getAuthClientAdapter, AuthCredentialRejectedError } from "@/lib/authBackend/client";

// app = アプリのセッションの操作(ドメインの services/client が作る)。使わない実装(firebase)は無視する
const auth = getAuthClientAdapter().bind({
  signInWithPassword: async (input) => {
    const res = await loginWithPassword(input); // アプリにログインする
    return { session: toSession(res.user), result: res }; // result は app でそのまま戻る
  },
  signOut: () => logout(),
});

const { session, idToken, app } = await auth.signInWithPassword({ email, password });
if (idToken !== null) await createSession({ idToken }); // 提供元のトークンをアプリのセッションに替える(firebase)
// idToken === null → 実装がもうアプリのセッションを作った(local)。app = 渡した操作が返した result

const stop = auth.observeSession((session) => { /* 今の状態ですぐ 1 回、変わるたびに */ });
```

- 選んだ実装が扱わない操作は `AuthOperationUnsupportedError` を投げる(local の `observeSession` は同期で投げる)

### 実装を選ぶ

- 選択表 `backend-selection.json` の `auth`(両方の点に効く)。書くのは `pnpm workflow backend-selection set auth <local | firebase>` だけ(手で書かない)。鍵が無いリポは `fill` が `firebase` を書く(compat fixed)
- 生成物 `./extensions/auth.ts`・`./extensions/authClient.ts` が選んだ 1 項目の `adapter` だけを読む(`pnpm generate extensions`)

### 提供元の項目を読む

```ts
// route・wiring の呼び手だけが読む(ドメインは wiring を読まない)。ドメイン認証のサービスへ引数で渡す
import { connectionProviderRegistry } from "@/wiring/authBackend";

const provider = connectionProviderRegistry.find("google"); // 名前 = 項目のファイル名。無ければ null(呼び手が 404 などに)
const url = await provider.start.authorizationUrl(state, nonce, redirectUri, codeChallenge, "login"); // 用途を渡す(省略 = login)。送り出すのは呼び手
const identity = await provider.verify({ code, nonce, redirectUri, codeVerifier, use: "login" });
// { issuer, subject, email, emailVerified, displayName, authTime, received, grantedScopes, keys }
const byIssuer = connectionProviderRegistry.findByIssuer("https://access.line.me");
const buttons = connectionProviderRegistry.list().map(({ name, label }) => ({ name, label })); // 画面へは loader で名前と表示名だけ
```

### テストで fake を入れる

```ts
import { setAuthAdapterOverride } from "@/lib/authBackend/server";
import { setAuthClientAdapterOverride } from "@/lib/authBackend/client";

setAuthAdapterOverride(fakeAuthAdapter);
setAuthClientAdapterOverride(fakeAuthClientAdapter);
// …
setAuthAdapterOverride(null); // 既定に戻す
setAuthClientAdapterOverride(null);
```

### 契約テスト

```ts
import { authContract, authClientContract, authClientContractAccount } from "@/lib/authBackend/node";

const report = await authContract.run(myAuthAdapter);
// 画面の側: 流す実装は authClientContractAccount(メール・パスワード)でログインできる状態で渡す
const clientReport = await authClientContract.run(myAuthClientAdapter);
// report.results = [{ name, status: "pass" | "fail" | "skipped", reason? }]
```

## API

### サーバーの点 auth

- `AuthAdapter` = `BackendAdapter & { bind(store: LocalCredentialStore): AuthOperations }`: 実装の形(`plugs/auth/<名前>.ts` の `export const adapter`)。`bind` が呼び手から資格の読み書きを受け取るただ 1 つの道
- `AuthOperations`(語 = 能力の名前 `auth.<語>`)
  - `createAccount({ email, password, displayName? })` → `{ accountId }`(同じメールは `AuthAccountExistsError`)
  - `updateAccount(accountId, { email?, password?, displayName?, phoneNumber?, disabled? })`(渡した欄だけ変える。`phoneNumber: null` = 外す。在らなければ `AuthAccountNotFoundError`)
  - `deleteAccount(accountId)`(在らなくても成功)
  - `getAccount(accountId)` / `findAccountByEmail(email)` → `AuthAccount | null`
  - `verifyCredential({ kind: "idToken", token } | { kind: "password", email, password })` → `VerifiedCredential`(通らなければ `AuthCredentialRejectedError`)
  - `accountIssuer()` → この実装のアカウントの身元の発行元(セッションの `idn.iss` と同じ字面。Firebase = `https://securetoken.google.com/<projectId>`、自前 = `"local"`。未設定・projectId が無ければ投げる)
  - `revokeSessions(accountId)`: 提供元の側のログインの失効(アプリのセッションの失効は呼び手)
  - `createEmailLink({ kind: "signIn" | "passwordReset" | "changeEmail", email, newEmail?, continueUrl })` → URL(送るのは呼び手)
- `AuthAccount` = `{ accountId, email, phoneNumber, disabled, linkedProviders }`(`linkedProviders` = つないだ外部の提供元 `{ providerId, uid }[]`。Firebase の providerData から password・phone を除いた物、自前は `[]`。auth の身元の表の埋め戻しが Google の身元を作るのに読む、D102)、`VerifiedCredential` = `{ accountId, email, phoneNumber, authTime, issuer, method }`(authTime = 提供元でログインした秒、無ければ null。issuer = 身元の発行者 = 提供元のトークンの iss をそのまま、自前は `LOCAL_AUTH_ISSUER` = "local"、(issuer, accountId) が身元の一意の鍵。method = 手段の短い名前 `AuthMethod`(`AUTH_METHODS` = pwd / link / sms / oauth / token、Firebase は sign_in_provider から写す)、分からなければ null)
- `LocalCredentialStore` = `findByEmail` / `findById` / `create`(accountId を決めて返す)/ `update` / `delete`、記録 `LocalCredentialRecord` = `{ accountId, email, passwordHash, displayName, phoneNumber, disabled }`

| 実装 | 資格 | createEmailLink | revokeSessions | 課金 | env |
| --- | --- | --- | --- | --- | --- |
| local | password | 扱わない | 何もしない | none | 無し |
| firebase | idToken(失効・無効化も拒む) | 扱う | リフレッシュトークンの失効 | mau | MY_SERVICE_ACCOUNT_KEY |

### 画面の側の点 authClient

- `AuthClientAdapter` = `BackendAdapter & { bind<R>(app: AuthClientAppSession<R>): AuthClientOperations<R> }`(`plugs/authClient/<名前>.ts` の `export const adapter`)
- `AuthClientAppSession<R>` = 呼び手が渡すアプリのセッションの操作 `{ signInWithPassword(input) → { session: AuthClientSession, result: R }, signOut() }`(資格の誤りは `AuthCredentialRejectedError` で投げる。R = 呼び手が要るログインの結果、lib は中を見ない)
- `AuthClientOperations`(語 = 能力の名前 `auth.<語>`)
  - `signInWithPassword({ email, password })` → `AuthClientSignIn<R>` = `{ session, idToken, app }`(idToken = サーバーの `verifyCredential({ kind: "idToken" })` に渡すトークン、null = 実装がもうアプリのセッションを作った。app = アプリのセッションの操作でログインした時のその結果 R、提供元でのログインは null)
  - `signInWithToken(token)` → `AuthClientSession`(サーバーが発行したトークン(Firebase のカスタムトークン等)でのログイン)
  - `signOut()`(ログインしていなくても成功)
  - `observeSession(listener)` → 聞くのをやめる関数(listener は今の状態ですぐ 1 回)
  - `getIdToken({ refresh? })` → トークンか null(`refresh: true` = 読み直して新しく)
  - `verifyPasswordResetCode(code)` → 対象のメール、`confirmPasswordReset(code, newPassword)`
  - `checkActionCode(code)` → `ActionCodeInfo` = `{ operation: "passwordReset" | "changeEmail" | "signIn" | "verifyEmail" | "other", email, previousEmail }`、`applyActionCode(code)`
  - `isEmailSignInLink(url)`(同期)・`signInWithEmailLink({ email, url })` → `AuthClientSignIn`(語は 2 つで `signInWithEmailLink`)
  - `changePassword({ email, currentPassword, newPassword })`(今のパスワードで確かめ直してから変える)
  - `linkPhoneNumber({ phoneNumber, mode: "add" | "replace", challengeContainer, onChallengeExpired? })` → `PhoneLinkChallenge` = `{ confirm(code) → AuthClientSignIn, clear() }`(人の確認(reCAPTCHA)は `challengeContainer` の要素か id に置く。その有効期限が切れると `onChallengeExpired` を呼ぶ。ログインしていなければ `AuthCredentialRejectedError`、番号のぶつかりは `AuthAccountExistsError("phoneNumber")`)
  - メールリンク・電話の `AuthClientSignIn` は提供元でのログインなので `app` はいつも null
  - 不正・期限切れのコード・リンク・トークン・資格は `AuthCredentialRejectedError`

| 実装 | 扱う操作 | トークン | 課金 | env |
| --- | --- | --- | --- | --- |
| local | signInWithPassword・signOut(アプリのセッションの操作で)・getIdToken(いつも null) | 無し(アプリのセッションの cookie) | none | 無し |
| firebase | すべて | Firebase の ID トークン | mau | NEXT_PUBLIC_FIREBASE_API_KEY・NEXT_PUBLIC_FIREBASE_PROJECT_ID |

### 提供元の項目の増設点 connectionProviders

- 項目 `ConnectionProviderItem`(`<lib>/plugs/connectionProviders/<名前>.ts` の `export const provider`、型は `./points`)
  - `issuer`: 身元の発行者の字面(ID トークンの iss、証しが oauth2 の提供元は項目が宣言する変わらない字面、D4)。項目どうしで重ならない。ログインと 02-4 の埋め戻しが同じ定数を読む
  - `label`・`defaultDisplayName`(任意、この提供元で新しく作った利用者の表示名の既定。ドメイン認証の設定の値が先に効く)
  - `isConfigured?()`: 鍵・秘密の値が揃っているか。false の項目は読み手の `list` / `find` / `findByIssuer` に出ない(開始・戻りは 404、画面にボタンが出ない)。省略 = いつも true
  - `proof`: 身元の証し方 `{ kind: "oidc" }`(ID トークンの検証、`@/lib/oidcVerify`)| `{ kind: "oauth2" }`(サーバーでコードの交換 + PKCE + state + 利用者の API で subject)| `null`(証しが無い)
  - `uses`: 出せる用途の名前(`login`・`notify`・`api` …)。証しが null の項目は `login` を並べられない(結び目が作る時に投げる = 起動・テストで止まる)
  - `buildRequest(use)` → `{ scopes, params? }`(用途ごとの範囲と提供元の値。LINE の `bot_prompt` など。uses に無い用途は投げる)
  - `keySlots`: 鍵の枠(鍵を持たない提供元は `[]`)、`revoke?(key)`: 鍵を提供元の側で取り消す(取り消しの無い提供元は省く)
  - `inAppBrowserUsable`: アプリ内ブラウザで使えるか(D64 (2)。Google は false)
  - `start.authorizationUrl(state, nonce, redirectUri, codeChallenge, use?)` → 認可の URL(文字列か Promise)。`codeChallenge` = PKCE の S256 の値(呼び手が作る)、`use` 省略 = `login`
  - `webhook?`(出来事の通知を受ける提供元だけ、D54 (6)): `{ isConfigured?(), verify(rawBody, headers) → boolean, decode(rawBody) → ConnectionEvent[] }`
    - `ConnectionEvent` = `{ issuer, subject (主の無い出来事は null), eventId, kind (提供元の語), occurredAt, payload (提供元の形のまま) }`。(項目の名前, eventId) が受け取りの記録の一意の鍵
    - `isConfigured` はログインの `isConfigured` と別(通知だけ使う fork も受けられる)。受け口・記録・処理の項目はドメイン認証(`/api/webhook/[provider]`、増設点 `connectionEvents`)
  - `verify({ code, nonce, redirectUri, codeVerifier, use? })` → `ConnectionIdentity` = `{ issuer, subject, email, emailVerified, displayName, authTime, received, grantedScopes, keys }`(`received` = 届いた情報の項目(OIDC の標準の名前、メール・画像は入れない)、`keys` = 鍵の枠に入れる `{ slot, accessToken, refreshToken, expiresAt }`(暗号にして書くのは呼び手)。通らなければ `AuthCredentialRejectedError`)
- 読み手 `ConnectionProviderRegistry` = `{ list(), find(name), findByIssuer(issuer), isKnown(name), findWebhook(name), listWebhooks() }`(list / find / findByIssuer は設定の揃わない項目を出さない。isKnown は設定に依らず結んだ項目か。findWebhook / listWebhooks は webhook が在り `webhook.isConfigured` の通る項目、ログインの設定に依らない)、返す項目 `ConnectionProvider` = 項目 + `name`(ファイル名)
- 結び目の作り手 `wireConnectionProviders({ connectionProviders })`(入口 `.`)。生成物 `src/wiring/authBackend.ts` が門番で絞った一覧を渡し `connectionProviderRegistry` を出す。宣言の誤りを並べる `connectionProviderProblems` も同じ所

### 共通

- 誤り(事実だけ。利用者への文言と状態コードは呼び手が決める): `AuthAccountExistsError`(`field`: email | phoneNumber)・`AuthAccountNotFoundError`・`AuthCredentialRejectedError`・`AuthOperationUnsupportedError`(`implementation`・`operation`)。写した元の誤りは `cause`
- 口の状態(`BackendStatus`、選んだ名前と `isConfigured` だけ): `authBackendStatus`(server の点)・`authClientBackendStatus`(画面の側の点)。生成物 `src/wiring/startup.ts` の起動時の知らせが `./server` から読む(2 行とも port `auth`)
- 選んだ実装・差し替え口(`createBackendOverride`): `getAuthAdapter()` / `setAuthAdapterOverride(adapter | null)`、`getAuthClientAdapter()` / `setAuthClientAdapterOverride(adapter | null)`
- 入口
  - `./server`: サーバーの点の使い口・自前の操作・口の状態(両方)・誤り・型
  - `./client`: 画面の側の点の使い口・誤り・型(node・firebase-admin は読まない)
  - `.`: 提供元の項目の結び目の作り手 `wireConnectionProviders`(生成物 `src/wiring/authBackend.ts` が読む)
  - `./points`: 型だけ
  - `./node`: `authContract`・`authClientContract`・`authClientContractAccount`・`createMemoryCredentialStore`・`createMemoryAppSession`

## Extension

- 実装を足す: 自分の lib の `plugs/auth/<名前>.ts`・`plugs/authClient/<名前>.ts`(口の点のすべてに同じ名前で)に字面の `declaration`(provides = 扱う語だけ)と `adapter` を書き、`authContract`・`authClientContract` をテストから流す。扱わない操作・資格は `AuthOperationUnsupportedError` を投げる
- 画面の側の項目は読んだだけでブラウザの SDK を初期化しない(起動時の知らせが `./server` から項目を読む): `isConfigured` は SDK を読まずに判定し、SDK は操作の中で遅い import で読む
- 選ぶ点の宣言は `extensionPoints.ts`(`select.port: "auth"`、任意でない口)
- 提供元を足す: 自分の lib の `plugs/connectionProviders/<名前>.ts` に `export const provider: ConnectionProviderItem`(型は `@/lib/authBackend/points`)を置き `pnpm generate extensions`
  - lib の plugs にだけ置く(ドメインには置かない)。DB を読み書きしない、受け取った値を確かめて身元を返すだけ。ID トークンの検証は `src/lib/oidcVerify` を使える
  - 鍵・秘密の値は自分の lib の config の値のファイルから読む(lib は process.env を読まない)

## Internals

- サーバーの firebase の操作は `firebase/operations.ts` の `createFirebaseAuthOperations(getAuth)`。Auth は呼ぶ時に得る(未設定なら `FirebaseNotConfiguredError` を素通し)。Firebase の誤りの名前(`auth/…`)だけを口の誤りに写し、通信の障害はそのまま投げる
- 電話番号を外す時は phone のプロバイダーも外す(`phoneNumber: null` と `providersToUnlink` は同時に渡せないので 2 回に分ける)
- local の照合は在らない・未設定・無効化を同じ拒否にする(どれかを外に漏らさない)
- 画面の側の firebase の操作は `firebaseClient/operations.ts` の `createFirebaseAuthClientOperations(loadSdk)`。SDK の口 `FirebaseClientSdk`(auth を束ねた薄い関数)の本物は `firebaseClient/sdk.ts` だけがブラウザの SDK(`@/lib/firebase/client`)を読み、項目が遅い import で 1 度だけ読む。設定済みの判定は純粋な `isFirebaseClientConfigured`(`@/lib/firebase`)
  - `isEmailSignInLink` は同期なので SDK を読まずに URL の字面で見る(`mode=signIn` と `oobCode`、動的リンクの `link`・`deep_link_id` の中も)
  - `observeSession` は SDK を読んでから購読する。読む前にやめれば購読しない
  - `changePassword` は今のパスワードでログインし直してからそのユーザーのパスワードを変える。`linkPhoneNumber` は読み直してトークンを新しくしてから、add = `linkWithPhoneNumber`、replace = `verifyPhoneNumber` → 今の phone を外す(無ければ飛ばす) → `linkWithCredential`
  - 写す誤りの名前: 資格の拒否 = wrong-password・invalid-credential・user-not-found・user-disabled・invalid-custom-token・invalid / expired-action-code・invalid-verification-code ほか、電話番号のぶつかり = credential-already-in-use・provider-already-linked ほか(一覧は operations.ts)。ほかは素通し(電話の文言は呼び手が cause の名前から決める)

## Verification

- `pnpm test src/lib/authBackend/contract.test.ts`(サーバーの点の契約を local(記憶の store)と firebase(偽の Admin Auth)に流す)
- `pnpm test src/lib/authBackend/connectionProviders/registry.test.ts`(提供元の項目の読み手: 名前・issuer で引く・並び・設定の揃わない項目を出さない・issuer の重なり・証しの無い login・webhook の引き方)
- `pnpm test src/lib/authBackend/clientContract.test.ts`(画面の側の点の契約を local(記憶のアプリのセッション)と firebase(偽の SDK の口)に流す)
