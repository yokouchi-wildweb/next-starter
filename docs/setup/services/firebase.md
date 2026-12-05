# Firebase（認証のクライアント）

セットアップ定義: `src/lib/firebase/plugs/setupServices/firebase.ts`。選択表（`backend-selection.json`）の口 `auth` で `firebase` を選んだ時に出る（サーバーの `auth` と画面の `authClient` の両方）。先に済ませる定義: [gcpServiceAccount](gcpServiceAccount.md)。

## 仕組み

- Firebase のプロジェクト = 同じ ID の GCP プロジェクト。Firebase を足すと GCP プロジェクトに Firebase の機能が付く。サービスアカウントの鍵（[gcpServiceAccount](gcpServiceAccount.md)）とファイルのバケット（[gcs](gcs.md)）も同じプロジェクトに置く
- 箱の関係
  - プロジェクト: Authentication・Firestore・旧バケット（Firebase の既定バケット）を持つ
  - Web アプリ: プロジェクトの中に登録する「ブラウザから使う入口」。登録すると、ブラウザの SDK の設定（`firebaseConfig`）が 1 組出る。この 6 つの値が持ち帰る値
- 値の読み手: 上書き `src/config/lib/firebase.config.ts` が `process.env.NEXT_PUBLIC_FIREBASE_*` を読み、lib `src/lib/firebase` に渡す（[README](../../../src/lib/firebase/README.md)）
  - `NEXT_PUBLIC_` の値はビルド時にブラウザのコードへ埋め込まれる。秘密ではない（守りは Firebase のルールと承認済みドメイン）。変えたら再ビルド / 開発サーバーの再起動が要る
  - 6 つのどれかが空なら、画面側の Firebase は「未設定」として動く（`isFirebaseClientConfigured()`。`auth` と `fstore` に触れると `FirebaseNotConfiguredError`）。全部空でもアプリは起動する
- このテンプレートが Firebase で使うのは、認証・Firestore（リアルタイム配信だけ）・旧バケットの読み取りだけ。Hosting は使わない（ホスティングは Vercel）。Cloud Functions も使わない
- 旧バケット（`NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`）: 新しいファイルは置かず、過去の URL の読み取りと、サーバー内部の旧位置（import・複製のコピー元など）にだけ使う。新しいファイルの置き場は [gcs](gcs.md) の 2 バケット
- 選択表で `auth` に `local` を選んだリポはこのセットアップ定義が出ない。チャット（chatRoom）・電話番号認証（phoneVerification）など Firebase の画面側を直に使う機能を開くなら、この値が要る

## 持ち帰る値

| 名前 | 手に入れ方 | 秘密 | `firebaseConfig` のキー |
|---|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | console | いいえ | `apiKey` |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | console | いいえ | `authDomain` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | console | いいえ | `projectId` |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | console | いいえ | `storageBucket` |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | console | いいえ | `messagingSenderId` |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | console | いいえ | `appId` |

- 置き場: `.env.development`・`.env.production`（雛形 `.env.example`）と、Vercel の環境変数
- 任意: `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID`（Analytics。無ければ Analytics は無効のまま動く。手順は [src/lib/firebase/README.md](../../../src/lib/firebase/README.md)「Firebase Analytics を使う」）

## 手順

### 1. プロジェクトと Web アプリ

1. [Firebase コンソール](https://console.firebase.google.com) でプロジェクトを作る。既にある GCP プロジェクト（[gcpServiceAccount](gcpServiceAccount.md) で作った物）には「Add Firebase to Google Cloud project」で足す（2026-12 実地。新しく作る時の Google アナリティクスの選択肢は 要確認、後から有効にできる）
   - 請求先つきのプロジェクトに足すと「Confirm Firebase pricing plan」で Blaze（従量）の確認が出る（人の手 payment）。この流れでは Analytics の画面は出なかった
   - サービスアカウントに `roles/firebaseauth.admin` を足す（[gcpServiceAccount](gcpServiceAccount.md) 手順 3。Firebase を足しても自動では付かない）
2. プロジェクトの概要から「アプリを追加」→ Web（`</>`）を選ぶ
3. アプリのニックネームを入れる。「Firebase Hosting も設定する」は付けない
4. 「アプリを登録」で SDK の設定（`const firebaseConfig = { ... }`）がそのまま出る。ここで写してもよい（後からは次の 2 で見られる）

### 2. 6 つの値を写す

1. 歯車 →「プロジェクトの設定」→「全般」→「マイアプリ」で Web アプリを選ぶ
2. SDK の設定（「構成」/ `const firebaseConfig = { ... }`）の各キーを、持ち帰る値の表のとおり env に写す
3. Vercel の Settings → Environment Variables にも同じ値を置く（本番・プレビュー）

### 3. Authentication

1. 「Authentication」の Get started で開始し、「ログイン方法」（Sign-in method）で使うプロバイダを有効にする
   - メール / パスワード: Email/Password → Enable → Save。テンプレートメールの送信者名・返信先は「テンプレート」で決める（要確認: 画面の名前）
   - Google・X など外部のログイン: 各サービスのページ（[google](google.md)・[x](x.md)）に従う。Firebase の承認済みリダイレクト URI は `https://<project-id>.firebaseapp.com/__/auth/handler`
2. 「設定」→「承認済みドメイン」に、アプリを開くドメイン（本番の独自ドメイン、プレビューのドメイン）を足す。既定で `localhost`・`<project-id>.firebaseapp.com`・`<project-id>.web.app` が入っている
3. 独自ドメインに切り替えたら、外部ログインのプロバイダ側の許可リダイレクト URI も独自ドメイン版へ直す。ドメインの追加そのものは Vercel（[新規プロジェクトの立ち上げ](../新規プロジェクトの立ち上げ_フォークからデプロイまで.md)「Vercel へのデプロイ」）
4. 本番の前にテストのユーザーで 1 度ログインし、「Users」に想定どおり出ることを見る
   - メールで登録した人はメールの行で出る。外部ログイン（Google・LINE）や管理者のセッションでも、アプリが `/api/auth/firebase-token` でカスタムトークンのアカウントを作るので、識別子が `-` の行が増える（uid = アプリの `users.id`）。退会と hard-delete の後始末（outbox）でこの行も消える

`/__/*` は `next.config` が `https://<NEXT_PUBLIC_FIREBASE_PROJECT_ID>.web.app/__/*` へ流す（プロジェクト ID が空なら流さない）。

### 4. Firestore（チャットなど、ブラウザが直に読み書きする機能を使う時だけ）

1. 「Firestore Database」でデータベースを作る。ネイティブモード。場所はバケットと同じリージョンが目安
2. ルールは全拒否から始める。リポ直下の雛形を写す

   ```bash
   cp firestore.rules.example firestore.rules
   ```

   - `firestore.rules` は fork が持つファイル（upstream は同梱しない）。fork のリポでコミットしてレビューする
   - サーバーの Admin SDK はルールを通らない。ブラウザから直に読み書きするコレクションにだけ allow を足す
3. 使う機能のルールを足す。チャット（chatRoom）なら [src/domains/core/chatRoom/firestore.rules.example](../../../src/domains/core/chatRoom/firestore.rules.example) の `match /chat_rooms` ブロックを `firestore.rules` の `documents` の中へ足す（参加者だけが読み書きでき、送信者は本人だけ。前提は `request.auth.uid` = アプリの `users.id`。方針は chatRoom の README「セキュリティルールの方針」）
4. fork の `firebase.json` に `"firestore": { "rules": "firestore.rules" }` を足す（fork が足してよい鍵。`storage` の設定は upstream のまま）。配備:

   ```bash
   firebase deploy --only firestore:rules --project <project-id>
   ```

   `firestore.rules` を変えたら同じコマンドで同期する
5. 複合インデックス: 管理画面のチャットルーム一覧を使うなら `chat_rooms` の（`deletedAt` 昇順、`updatedAt` 降順）が必須。一覧と作り方は [chatRoom の README](../../../src/domains/core/chatRoom/README.md)「Firestore 複合インデックス」

### 5. 旧バケットの全拒否ルール（Storage）

ファイルの保存・読み取り・削除はアプリのサーバーが判定し、ブラウザは署名付き URL で GCS に直に送る（[src/lib/storage/README.md](../../../src/lib/storage/README.md)）。Firebase Storage のクライアント SDK の経路は使わない。旧バケットにクライアント SDK から触れないよう、リポ直下の `storage.rules`（全拒否、upstream 同梱、fork でも変えない）と `firebase.json` を配備する。

```bash
firebase deploy --only storage --project <project-id>
```

- 旧 URL（ダウンロードトークン付き URL・公開 URL）はルールを通らないので、配備後も読める
- 既存のプロジェクトを切り替える時は順序厳守: ① アプリを配備 → ② 本番で新しい経路のアップロード・表示・削除・中止を各 1 回確かめる → ③ `storage.rules` を配備 → ④ 旧 URL のサンプルが表示されることを確かめる。③ を ① より先にすると、旧アプリのクライアント SDK の経路がその時点で止まる
- 新規プロジェクトでは ③ を最初に行ってよい。Firebase の Storage を一度も始めていない（既定バケットが無い）プロジェクトは配備しなくてよい（守る旧バケットが無い）
- 旧バケットの CORS は、旧 URL のバイトをブラウザで読む機能を使う時だけ: [Storage の CORS 設定](../StorageのCORS設定（リモートメディア読み取りの基盤前提）.md)

## 人にしかできない場面

- login: Firebase コンソール（Google アカウント）へのログイン、プロジェクトの作成
- consent: プロジェクト作成時の Firebase の規約への同意
- payment: 請求先つきの GCP プロジェクトに Firebase を足すと出る Blaze（従量）の料金プランの確認
- `firebase deploy` は `firebase login`（ブラウザ）を済ませた端末で動く。CLI は `npx firebase-tools@latest <命令>` でも動く（要確認: ログインの共有）

## 確かめ方

- env の 6 つを入れて開発サーバーを起動し直し、ログイン画面からメール / パスワードでログインできる（6 つのどれかが空なら `FirebaseNotConfiguredError`）
- `firebase deploy --only firestore:rules` / `--only storage` が成功を表示する
- 管理画面のチャットルーム一覧がエラーにならない（複合インデックス）

## 落とし穴

- 「ログインしていれば全部読み書きできる」ルール（`allow read, write: if request.auth != null;`）は使わない。ログインした誰もが他人のデータを読み書きできる
- 旧バケットのルールを、アプリの配備より先に既存のプロジェクトへ配備すると、旧アプリのアップロードがその場で止まる（手順 5 の順序）
- 料金: 無料の Spark でメール / パスワードの認証と Firestore の無料枠が使える。Firebase の Cloud Storage（既定バケット）と電話番号認証の SMS は Blaze（従量課金）が要る（要確認: 公式の料金表で）
- `NEXT_PUBLIC_*` を変えても再ビルドしないと古い値のまま
