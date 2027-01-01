# `src/lib/firebase`

## Overview

Firebase SDK のクライアント・サーバーの初期化と、各種のユーティリティ。閉じた lib(`package.json` の exports)で、外からは 3 つの入口だけで読む。

- `@/lib/firebase`(入口 `.`、client でも server でも読める): client の設定済みの判定 `isFirebaseClientConfigured`(純粋、SDK を読まず初期化しない。サーバーの起動時の知らせの読み手 `@/lib/authBackend` も読む)・誤り `FirebaseNotConfiguredError`・`hasFirebaseErrorCode`、鍵の正規化 `normalizeJsonString`(firebase-admin を読まない純粋な関数。`scripts/operations/storage/iam/iamGrant.ts` も読む)、設定の型 `FirebaseOverride` など
- `@/lib/firebase/client`(入口 `./client`、読み込むとブラウザの SDK の app を初期化する): `app`・`auth`・`fstore`・`isFirebaseClientConfigured`(`.` と同じ物)・Analytics(根の layout が手で描く常駐の部品 `FirebaseAnalytics` も)
- `@/lib/firebase/server`(入口 `./server`、Admin SDK): `isFirebaseServerConfigured`・`getServerApp` / `Auth` / `Firestore` / `Storage`・Firebase Auth のユーザー操作・プロジェクトのハッシュの鍵の読み出し `readPasswordHashKeys`
- 設定: `config.ts`(既定 + 上書き `src/config/lib/firebase.config.ts`)。lib の中は env を読まない(Usage「設定」)
- ファイル: [src/lib/storage](../storage/README.md)(Firebase Storage のクライアント SDK の経路は無い。リポ直下の `storage.rules` は全拒否)
- 使う時・直す時の決まりは札 .claude/rules/items/lib/firebase.md にある。この README は使い方と仕組み

## Usage

### 設定(上書き src/config/lib/firebase.config.ts)

値は上書きの 1 ファイルから受ける(置き方: [src/lib/README.md](../README.md)「設定の届け方」)。上流の上書きは今までの env の名前をそのまま読む:

```ts
// src/config/lib/firebase.config.ts
import type { FirebaseOverride } from "@/lib/firebase";

export default {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  // authDomain・projectId・storageBucket・messagingSenderId・appId・measurementId も同じ形(NEXT_PUBLIC_FIREBASE_*)
  serviceAccountKey: () => process.env.MY_SERVICE_ACCOUNT_KEY,
  passwordHashKeys: {
    signerKey: () => process.env.FIREBASE_PASSWORD_HASH_SIGNER_KEY,
    // saltSeparator・rounds・memCost も同じ形(FIREBASE_PASSWORD_HASH_*)
  },
} satisfies FirebaseOverride;
```

- 公開の値(`FirebasePublicConfig`: `apiKey`・`authDomain`・`projectId`・`storageBucket`・`messagingSenderId`・`appId`・`measurementId`): `process.env.NEXT_PUBLIC_*` をこの字面で書く(client ではビルド時に埋め込まれる。変数を介すと埋め込まれない)。既定はすべて `""`(= 未設定)
- サーバーだけの値(`FirebaseServerConfig`: `serviceAccountKey`): 呼んだ時に読む関数。`./server` の中でだけ、Admin を使う時に毎回呼ぶ(読み込み時には読まない)。関数の本体は client にも載るが、値は載らない(埋め込まれるのは `NEXT_PUBLIC_*` だけ)
- パスワードのハッシュの鍵(`passwordHashKeys`、サーバーだけの値): Firebase から持ち込んだパスワードを自前のログインで照らす時だけ要る 4 つ。1 つずつ、呼んだ時に読む関数。入口 `.` の `firebasePasswordHashKeys()` が 4 つの今の値を返す(空の物も字面のまま)
  - 読み手は `@/lib/authBackend` の自前の照合だけ。Admin SDK を読まずに済むように `./server` ではなく `.` に置く。client で呼んでも env が無いので値は出ない
  - 埋め方: `pnpm ops setup firebase-password-keys`(Firebase から読んで env のファイルに書く。[scripts/operations/setup](../../../scripts/operations/setup/README.md))。手で取る所は Firebase コンソールの Authentication > Users > パスワード ハッシュのパラメータ。持ち込みをしないリポは空のまま(ほかの動きは変わらない)
- 別の env の名前で読みたい fork は自分の上書きの右辺を変える

### Firebase Analytics を使う

#### セットアップ

##### 1. Firebase コンソールで Analytics を有効化

1. [Firebase コンソール](https://console.firebase.google.com/) にアクセス
2. プロジェクトを選択
3. 左メニューの「Analytics」をクリック
4. 「Analytics を有効にする」をクリック
5. Google Analytics アカウントを選択または新規作成
6. 有効化完了後、プロジェクト設定 > 全般 > 「マイアプリ」から **Measurement ID**（`G-XXXXXXXXXX` 形式）を取得

##### 2. 環境変数を設定

上書きの `measurementId`(上流は `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` を読む)に届くよう、env ファイル(`.env.development`、本番は `.env.production`)に Measurement ID を追加します。

```bash
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=G-XXXXXXXXXX
```

**フォーク先での利用**: この値を設定しなければ Analytics は自動的に無効化されます（エラーは発生しません）。

##### 3. 送信を有効にし、同意の扱いを決める

Measurement ID を入れただけでは何も送りません。analyticsConsent の上書き `src/config/lib/analyticsConsent.config.ts` に `enabled: true` を書いて有効にします（門の仕様は [src/lib/analyticsConsent/README.md](../analyticsConsent/README.md)）。

- `enabled: true` + `consent: "required"`（既定）: 同意バナー / CMP が `setAnalyticsConsent("granted")` を呼ぶまで、初期化（gtag の読み込み）も page_view も trackEvent もしない
- `enabled: true` + `consent: "notRequired"`: 同意を待たずに送る（同意の取得を求めない運用）

##### 4. 動作確認

開発サーバーを起動し、Firebase コンソールの「Analytics > DebugView」でイベントが送信されていることを確認します。

```bash
pnpm dev
```

DebugView を有効にするには、ブラウザの開発者ツールで以下を実行します：

```js
localStorage.setItem('debug_mode', 'true');
```

#### 使い方

##### ページビューの自動トラッキング

この lib の `FirebaseAnalytics`(`@/lib/firebase/client`、`client/FirebaseAnalytics.tsx`)を根の layout `src/app/layout.tsx` が手で 1 度だけ描いており(lib の常駐は根の layout が描く)、送ってよいとき（上の 3.）はルート遷移時に自動で `page_view` イベントが送信されます。同意が後から出たときは、その時点のページの `page_view` を 1 回送ります。`page_view` を送るのはこのコンポーネントだけで、初期化は `send_page_view: false`（gtag が初期化のときに自分で送る page_view を止める。止めないと最初のページが 2 回数えられる）。GA4 のプロパティの拡張計測「ブラウザの履歴イベントに基づくページの変更」が有効だと、遷移ごとに gtag も送る(page_view が 2 回数えられる)

```tsx
// src/app/layout.tsx（設定済み）
<Suspense fallback={null}>
  <FirebaseAnalytics />
</Suspense>
```

##### カスタムイベントの送信

任意のイベントを送信するには `trackEvent` 関数を使用します。

```tsx
import { trackEvent } from "@/lib/firebase/client";

// ボタンクリックをトラッキング
function handleClick() {
  trackEvent("button_click", {
    button_name: "signup",
    page: "/register",
  });
}

// 購入完了をトラッキング
function handlePurchase(amount: number) {
  trackEvent("purchase", {
    value: amount,
    currency: "JPY",
  });
}
```

##### ページビューの手動送信

特定のタイミングでページビューを送信したい場合は `trackPageView` を使用します。

```tsx
import { trackPageView } from "@/lib/firebase/client";

// モーダル内のコンテンツ表示をページビューとして記録
trackPageView("/modal/terms", "利用規約");
```

#### トラブルシューティング

##### イベントが送信されない

1. **環境変数の確認**: `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID`(上書きの `measurementId`)が正しく設定されているか確認
2. **ブラウザ拡張機能**: 広告ブロッカーが Analytics をブロックしている可能性あり
3. **開発環境**: DebugView で確認（本番レポートには反映に時間がかかる）

##### SSR でエラーが発生する

Analytics はクライアントサイドでだけ動く。サーバーサイドで呼ぶとエラーになりうる。

```tsx
// NG: コンポーネントのトップレベルで呼び出す
const analytics = getFirebaseAnalytics(); // SSR時にエラーの可能性

// OK: useEffect内で呼び出す
useEffect(() => {
  trackPageView("/page");
}, []);
```

## API

### サーバー側ヘルパー(Admin SDK)

すべて Admin SDK ベースで、セキュリティルールを経由しない。
未設定時は下記すべてが `FirebaseNotConfiguredError("server")` になります（Internals「未設定モード」）。

`@/lib/firebase/server`（`server/app.ts`。シングルトン・遅延初期化。サービスアカウントは設定の `serviceAccountKey()` が返す JSON、`projectId` / `storageBucket` はクライアントと同じ設定の公開の値。空の値は渡さない）

- `getServerApp()` / `getServerAuth()` / `getServerFirestore()` / `getServerStorage()`

ファイルの保存・読み取り・削除は `src/lib/storage`（[Storage の使い方](../storage/README.md)）。`getServerStorage()` を使うのはその GCS 実装（`src/lib/storage/server/gcs.ts`）と `scripts/operations/storage/` だけ。Firebase Storage のクライアント SDK の経路はありません（リポ直下の `storage.rules` は全拒否）。

`@/lib/firebase/server`（`server/authAdmin.ts`。Firebase Auth ユーザー操作。`uid` は Firebase のアカウントの id = その身元の subject）

- `firebaseProjectId()` — 設定の projectId（空なら null）。Admin SDK を起こさないので、鍵の誤りで投げない
- `getAuthUser(uid)` — 存在しなければ null
- `deleteAuthUser(uid)` / `disableAuthUser(uid)` / `enableAuthUser(uid)` / `revokeAuthTokens(uid)` — 対象ユーザーが既に存在しない場合は警告ログのみで正常終了
  - 正常終了にする誤りは `auth/user-not-found` だけ。権限の不足・API の停止・通信の失敗などは投げたまま
  - Firebase Auth を一度も用意していないプロジェクトの誤り `auth/configuration-not-found` も投げたまま。公式の説明は無く（SDK の説明は「指定した ID の設定が無い」だけ）、実物の応答で見た。「消す物が無い」と受け取るかは呼び手が決める（受け取るのは auth の送り箱の処理 `auth.deleteCustomTokenAccount` だけ）

`@/lib/firebase/server`(`server/passwordHashConfig.ts`。プロジェクトがパスワードのハッシュに使う鍵の元の値)

- `readPasswordHashKeys(): Promise<{ signerKey, saltSeparator, rounds, memCost }>` — Firebase のプロジェクトの設定を 1 回読む(読むだけ。`GET https://identitytoolkit.googleapis.com/admin/v2/projects/<プロジェクト>/config` の `signIn.hashConfig`、時間切れ 10 秒)。プロジェクトは設定の `projectId`、`signerKey` と `saltSeparator` は API の base64 のまま。値は秘密なので、出さない・ログに書かない
- `FirebaseHashConfigUnavailableError` — 権限が無い(403)か、応答にハッシュの設定が無い。文は要る権限の名前と付け方で、値は持たない。ほかの失敗(API が止まっている・時間切れなど)は誤りのコードだけを持つ `Error`
- 要る権限: `firebaseauth.configs.get` と `firebaseauth.configs.getHashConfig`。付ける人 = ロールを作れて IAM を変えられる人か、プロジェクトのオーナー
  - 画面: Google Cloud コンソール > IAM と管理 > ロール で 2 つの権限を持つロールを作り、IAM でサービスアカウントに付ける
  - 命令: `gcloud iam roles create <ロールID> --project=<プロジェクト> --permissions=firebaseauth.configs.get,firebaseauth.configs.getHashConfig` の後に `gcloud projects add-iam-policy-binding <プロジェクト> --member=serviceAccount:<メール> --role=projects/<プロジェクト>/roles/<ロールID>`
  - 外す: 同じ引数で `gcloud projects remove-iam-policy-binding`

### 誤り(`@/lib/firebase`。`errors.ts`)

- `FirebaseNotConfiguredError(side)`: 未設定で触れたときの誤り。`side` = `"client"` | `"server"`。共通の親 `BackendNotConfiguredError`(`@/lib/errors`)を継ぐ(`port` `"firebase"`、`missing` = client は `NEXT_PUBLIC_FIREBASE_API_KEY`・`NEXT_PUBLIC_FIREBASE_PROJECT_ID`、server は `MY_SERVICE_ACCOUNT_KEY`)
- `hasFirebaseErrorCode(error, expectedCode)`: Firebase エラーのコードが `expectedCode` か(型ガード)

### Analytics

#### `getFirebaseAnalytics(): Analytics | null`

Firebase Analytics インスタンスを取得します。

- SSR 環境では `null` を返す
- 設定の `measurementId` が空の場合は `null` を返す

```tsx
import { getFirebaseAnalytics } from "@/lib/firebase/client";

const analytics = getFirebaseAnalytics();
if (analytics) {
  // Analytics が有効な場合の処理
}
```

#### `trackPageView(pagePath: string, pageTitle?: string): void`

ページビューイベントを送信します。

| パラメータ | 型 | 説明 |
|-----------|-----|------|
| `pagePath` | `string` | ページのパス（例: `/about`） |
| `pageTitle` | `string?` | ページタイトル（省略時は `document.title`） |

#### `trackEvent(eventName: string, eventParams?: Record<string, unknown>): void`

カスタムイベントを送信します。

| パラメータ | 型 | 説明 |
|-----------|-----|------|
| `eventName` | `string` | イベント名（例: `button_click`） |
| `eventParams` | `Record<string, unknown>?` | イベントパラメータ |

#### 推奨イベント

Google Analytics 4 では以下の推奨イベントを使用すると、自動的にレポートが生成されます。

| イベント名 | 用途 | 主なパラメータ |
|-----------|------|----------------|
| `login` | ログイン | `method` |
| `sign_up` | 会員登録 | `method` |
| `purchase` | 購入完了 | `value`, `currency`, `items` |
| `add_to_cart` | カート追加 | `value`, `currency`, `items` |
| `search` | 検索実行 | `search_term` |
| `share` | コンテンツ共有 | `content_type`, `item_id` |

詳細: [GA4 推奨イベント](https://support.google.com/analytics/answer/9267735)

## Extension

- 外部サービスのセットアップ定義(lib setup の増設点 `setupServices`): `plugs/setupServices/firebase.ts`・`plugs/setupServices/gcpServiceAccount.ts`。字面だけ、一覧は生成物 `src/wiring/setup.ts`。手順のページ: docs/setup/services/firebase.md・docs/setup/services/gcpServiceAccount.md

## Internals

### 未設定モード(Firebase なしで起動する)

`pnpm ops setup env` 直後は `NEXT_PUBLIC_FIREBASE_*` と `MY_SERVICE_ACCOUNT_KEY` が全て空で、上書きから届く設定の値も空です。この状態でも dev サーバーが起動し、トップページや `/api/health` が表示できることを手順書（`docs/setup/新規プロジェクトの立ち上げ_フォークからデプロイまで.md` §3）で約束しています。そのための契約は次のとおりです。

| 層 | 判定関数 | 未設定時の挙動 |
|---|---|---|
| client (`client/app.ts`) | `isFirebaseClientConfigured()`（`client/configured.ts`。設定の要る 6 つ apiKey・authDomain・projectId・storageBucket・messagingSenderId・appId が非空。空白だけは空。空の鍵は `firebaseClientMissing()`） | `app` は従来どおり生成（空設定でも throw しない）。`auth` と `fstore` は初期化せず、触れた瞬間に `FirebaseNotConfiguredError("client")` を投げる Proxy になる（`import { auth, fstore }` の形状は不変。`collection(fstore, …)` などの SDK 関数も同じエラーで即座に止まる） |
| server (`server/app.ts`) | `isFirebaseServerConfigured()`（`serviceAccountKey()` が非空。呼ぶたびに読む） | `getServerApp / getServerAuth / getServerFirestore / getServerStorage` が `FirebaseNotConfiguredError("server")` を投げる（遅延初期化なので import だけでは失敗しない） |

- 判定は「未設定」だけ。設定済みで初期化・接続に失敗した場合は理由付きの Error / Firebase SDK のエラーになる（`DatabaseNotConfiguredError` と同じ線引き）
- 全ページに常時マウントされる経路は未設定でも落ちない: `useFirebaseAuthSync`（root layout の `AuthSessionClientProvider` から呼ばれる）と `getFirebaseAnalytics` は `isFirebaseClientConfigured()` でスキップする
- Firestore の `createFirestoreCrudService`（`@/lib/crud/server`）は構築時に Firestore を解決せず、初回のメソッド呼び出し時に memoize する。これにより `serviceRegistry` 経由で全 API ルートが module 評価時に落ちることを防いでいます。
- それ以外の消費者（ログイン hooks、メール送信、Storage 等）はガード不要です。未設定で呼べば即座に `FirebaseNotConfiguredError` になり、ユーザーには画面ごとの失敗の文が出ます(案内の文は出しません)。ブラウザで起きた時は、開発中だけ、足りない env の案内をコンソールに 1 回出します(`client/notConfigured.ts` の `firebaseClientNotConfigured()`。直に `FirebaseNotConfiguredError("client")` を投げる代わりに使う)。

未設定で動く範囲と、各機能に必要な設定の一覧は手順書の「機能別に必要なバックエンド」を参照してください。

## Related

- Storage: [src/lib/storage/README.md](../storage/README.md)
- 送信の門: [src/lib/analyticsConsent/README.md](../analyticsConsent/README.md)
- Firestore の読み書き: `src/lib/firestore/README.md`
