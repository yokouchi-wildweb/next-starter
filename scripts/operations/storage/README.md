# scripts/operations/storage

## Overview

- ファイル保存の新基盤（[src/lib/storage/README.md](../../../src/lib/storage/README.md)）が使うバケットを用意するスクリプト。
- `setup.ts`（`pnpm ops storage setup`）: 新しい公開バケット（pub）と非公開バケット（priv）を冪等に用意し、名前 2 つと公開 URL を env へ届ける（部品 `lib.envNames.ts`、テスト `envNames.test.ts`）
- `setup-cors.ts`（`pnpm ops storage setup-cors`）: 旧バケット（Firebase の既定バケット）の CORS 設定。新しい 2 バケットには使わない（`pnpm ops storage setup` が CORS まで設定する）

## Usage

`pnpm ops storage setup` の手順。

### 前提

- サービスアカウント（`MY_SERVICE_ACCOUNT_KEY`）に「Storage 管理者」（`roles/storage.admin`、プロジェクト単位）。手順は下の「サービスアカウントへの役割の付与」
- バケット名は GCS 全体で一意。プロジェクト ID を含めた名前にすると衝突しにくい（例 `<project-id>-pub` / `<project-id>-priv`）
- 新しい 2 バケットは Firebase に登録しない（クライアント SDK からの経路を作らない）

### サービスアカウントへの役割の付与

- Firebase が用意する既定の管理用サービスアカウント（`firebase-adminsdk-…@<project-id>.iam.gserviceaccount.com`）は「Storage 管理者」を持たない。新しい fork では付与しないと HTTP 403 で止まる
- 足りないまま実行すると（`--dry-run` でも）、値を埋めた付与の 1 行と GCP コンソールの IAM ページの URL を表示して止まる。スクリプトは付与を実行しない
- サービスアカウントは自分に役割を付けられない。プロジェクトのオーナーの資格（gcloud のログイン）で表示された 1 行を実行する。gcloud が無ければ GCP コンソールの Cloud Shell で実行できる
  - 形: `gcloud projects add-iam-policy-binding <project-id> --member=serviceAccount:<サービスアカウントのメール> --role=roles/storage.admin`
  - `<project-id>` は `NEXT_PUBLIC_FIREBASE_PROJECT_ID`（無ければキーの `project_id`）、メールはキーの `client_email`。バケットはこのプロジェクトに作られる
- 付けた後は `--dry-run` からやり直す（反映に 1〜2 分かかることがある）
- 役割の幅: バケットの作成・IAM の設定・CORS の更新（`storage.buckets.create` / `setIamPolicy` / `update`）と、アプリのオブジェクトの読み書きをまとめて持つ定義済みの役割が `roles/storage.admin`。より狭くするにはカスタムロールが要る
- HTTP 401 で止まった場合はキーそのものが無効・失効している。役割の付与では直らないので、キーを発行し直して設定する

### 実行

```bash
# 1. 予定だけを表示（読み取りのみ。何も変えない）
pnpm ops storage setup -- --pub <公開バケット> --priv <非公開バケット> --origin https://app.example.com --dry-run

# 2. 実行
pnpm ops storage setup -- --pub <公開バケット> --priv <非公開バケット> --origin https://app.example.com [--origin http://localhost:3000] [--location asia-northeast1]

# 3. もう一度実行して、全項目が「変更なし」になることを確かめる
pnpm ops storage setup -- --pub <公開バケット> --priv <非公開バケット> --origin https://app.example.com [--origin http://localhost:3000]
```

- `--origin` はアプリの Origin（scheme + host、末尾の `/` なし）。1 つ以上必須で、本番・プレビュー・ローカルなど、ブラウザから直接アップロードする Origin をすべて並べる。`*` は受け付けない
- `--pub` / `--priv` を省略すると env の `STORAGE_PUBLIC_BUCKET` / `STORAGE_PRIVATE_BUCKET` を使う。`ENV_FILE` で読む env ファイルを変えられる（既定 `.env.development`）
- 旧バケット（`NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`）の名前と、pub / priv に同じ名前は指定できない

### 用意した後

- env の名前（2 つのバケットが揃った後に命令が届ける。途中で止まった時は何も書かない）
  - 書く名前: `STORAGE_PUBLIC_BUCKET` / `STORAGE_PRIVATE_BUCKET` / `NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL`（`https://storage.googleapis.com/<公開バケット>`、`STORAGE_PUBLIC_PREFIX` があればその後ろまで）
  - 開発（向き先のファイル、既定 `.env.development`）: 無いか空の行だけに書く。値の入った行は触らない。今の公開バケットが `--pub` と違えば公開 URL も書かず、食い違いを 1 行出す
  - 本番: 命令は書かない（本番の env を書く許可 `evp` は今ある入口が取る）。足りない名前と値、渡す命令の 1 行を出す: Vercel につないだリポ = `pnpm ops vercel env-add … production`、つないでいないリポ = `pnpm ops setup env-production …`
    - Vercel の本番にある名前は出さない。名前を読めない時は理由だけ出す。公開バケットか接頭辞が Vercel にだけある時は、値を読めないので公開 URL を出さない
  - `--dry-run` は書く予定を出すだけ。3 つとも入っていれば「変更なし」
  - `STORAGE_PUBLIC_PREFIX` / `STORAGE_PRIVATE_PREFIX`（任意。バケット内の置き場所の接頭辞）は人が先に置く
- `NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL` はビルド時に埋め込まれ、`next.config.ts` の画像の許可リスト（remotePatterns）でも読むので、設定・変更したら再ビルド / 開発サーバーの再起動が必要
- GCP プロジェクトに Firebase の既定バケットが無い fork（Firebase の Storage を一度も始めていない。バケットが 0 個）は、旧バケットの全拒否ルールの反映（notice `.notices/20261023-174826-storage-cutover.md` の manual_steps ③ `firebase deploy --only storage`）が不要。守る旧バケットが無い
- env が未設定のままでも起動はする。アップロードなどファイルの経路を使った時点で `StorageNotConfiguredError` になる（旧バケットへの読み替えはしない）

## Internals

### 用意する状態

- 共通: UBLA（均一なバケットレベルのアクセス）有効、CORS（`--origin`、GET / HEAD / PUT、署名 PUT と再開可能アップロードのヘッダー、max-age 3600 秒）
- pub: allUsers に `roles/storage.legacyObjectReader`（オブジェクトの get のみ。一覧は不可）、公開アクセス防止は inherited
- priv: 公開アクセス防止を enforced、allUsers / allAuthenticatedUsers の権限なし

### 冪等性と停止

- バケットが無ければ作る。あれば次の項目を比べ、食い違えば**上書きせずに差分を表示して止まる**
  - location / UBLA / 公開アクセス防止 / CORS
  - priv の公開権限、pub の想定外の公開権限
- 自動で変えるのは pub の公開読み取りの権限を足すことだけ（足すだけなので止まらない）
- 2 回目以降は全項目が「変更なし」になる。止まった場合は表示された差分を手で直す（スクリプトは既存の設定を書き換えない）

### 組織のポリシーで止まる場合

- GCP プロジェクトが組織に属し、組織のポリシーで公開アクセスの防止（`storage.publicAccessPrevention`）やドメイン制限の共有（`iam.allowedPolicyMemberDomains`）が強制されていると、pub に allUsers を付けられずエラーで止まる
- この場合は pub の公開を保留し、組織の管理者にそのバケットだけの例外を相談する。個別の ACL や `makePublic` で回避しない（UBLA では使えず、規則の外の公開になる）
- 組織に属するかは `gcloud projects describe <project-id>` の `parent` で確かめられる

### location（作成場所）

- 既定は `asia-northeast1`。`--location` で変えられる。作成後は変えられない（既存バケットと違えば止まる）
- 旧バケットと location が違うと、旧 URL のファイルを新しいバケットへ copy するとき（import・複製）に地域をまたぐ rewrite になる
  - 大きなファイルは rewrite が複数回の呼び出しに分かれ、時間がかかる。地域間の転送料金もかかる
  - 旧バケットの location は GCP コンソールのバケット詳細、または `gcloud storage buckets describe gs://<旧バケット> --format="value(location)"` で確かめられる
  - 大量の copy が見込まれるなら、旧バケットと同じ location を `--location` で指定することを検討する
