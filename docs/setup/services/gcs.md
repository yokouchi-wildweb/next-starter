# Google Cloud Storage（ファイルの置き場）

セットアップ定義: `src/lib/storage/plugs/setupServices/gcs.ts`。ストレージは常に開いているので、どのリポにも出る。先に済ませる定義: [gcpServiceAccount](gcpServiceAccount.md)。

## 仕組み

- アップロードされたファイルは GCS のバケットに置く。ブラウザはアプリのサーバーが出す署名付き URL で GCS へ直に送り、保存・読み取り・削除の判定はアプリのサーバーだけが行う（[src/lib/storage/README.md](../../../src/lib/storage/README.md)）
- 箱の関係
  - バケット: GCS の入れ物。名前は GCS 全体で一意。プロジェクト（[gcpServiceAccount](gcpServiceAccount.md)）の中に作る
  - 公開バケット（pub）: 誰でも URL で取得できる（オブジェクトの get だけ、一覧は不可）。公開のファイル（画像など）を置く
  - 非公開バケット（priv）: 公開アクセス防止を強制。署名付き URL でだけ読める
- 2 つは Firebase に登録しない（Firebase のクライアント SDK からの経路を作らない）。Firebase の既定バケット（旧バケット、`NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`）とは別物で、旧バケットは過去の URL の読み取りにだけ使う（[firebase](firebase.md)）
- 値の読み手: lib `src/lib/storage` の上書き（`stores.pub` / `stores.priv` の `bucket`）。GCS へは Firebase Admin SDK を通り、鍵 `MY_SERVICE_ACCOUNT_KEY` で名乗る
- 未設定でも起動はする。アップロードなどファイルの経路を使った時点で `StorageNotConfiguredError` になる（旧バケットへの読み替えはしない）

## 持ち帰る値

| 名前 | 手に入れ方 | 秘密 |
|---|---|---|
| `STORAGE_PUBLIC_BUCKET` | run | いいえ |
| `STORAGE_PRIVATE_BUCKET` | run | いいえ |
| `NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL` | run | いいえ |

- バケットの 2 つはバケットの名前（`gs://` は付けない）。既定は `<project-id>-pub` / `<project-id>-priv`（手順 2）
- `NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL` は公開ファイルの配信元（`https://storage.googleapis.com/<公開バケット>`、接頭辞を使うならその後ろまで）。無いと公開の画像が表示されない
- 手順 3 の命令が 3 つとも開発の env の空の行に書く（値の入った行は触らない）
- 置き場: `.env.development`・`.env.production` と、Vercel の環境変数

## 手順

1. 課金: プロジェクトに請求先アカウントが紐付いていること（[gcpServiceAccount](gcpServiceAccount.md) 手順 1）。課金を有効にしないと自前のバケットは作れない（無料枠を使う時も課金アカウントは必須）
2. 名前を決める: 既定は `<project-id>-pub` / `<project-id>-priv`（GCS 全体で一意。プロジェクト ID を含めると衝突しにくい）。取られていれば別の名前にする。旧バケットと同じ名前は使えない
3. `pnpm ops storage setup` で 2 つを用意する（UBLA・公開側の allUsers の読み取り・非公開側の公開アクセス防止・CORS まで冪等に設定する）

   ```bash
   # 予定だけを表示（何も変えない）
   pnpm ops storage setup -- --pub <公開バケット> --priv <非公開バケット> --origin https://app.example.com --dry-run
   # 実行（定義の run と同じ 1 行。--origin はブラウザから直にアップロードする Origin をすべて。本番・プレビュー・ローカル）
   pnpm ops storage setup -- --pub <project-id>-pub --priv <project-id>-priv --origin <アプリの公開 URL> --origin http://localhost:3000 [--location asia-northeast1]
   ```

   - 初回の出力: 公開側は作成・UBLA・allUsers の読み取り（legacyObjectReader）・CORS、非公開側は作成・UBLA・公開アクセス防止の強制・CORS

   前提（サービスアカウントに Storage 管理者）・location の選び方・止まった時の読み方は [scripts/operations/storage/README.md](../../../scripts/operations/storage/README.md)
4. env: 開発は手順 3 が書いた。本番は手順 3 の出力の最後に、足りない名前と、渡す命令の 1 行が出る（Vercel につないだリポは `pnpm ops vercel env-add`、つないでいないリポは `pnpm ops setup env-production`）。その行のとおりに 1 回で渡す
   - 本番で別のバケットを使うなら、その名前で `--env production` を付けて手順 3 をもう一度（出た行を渡す。本番のファイルには命令は書かない）
   - 公開 URL を独自の配信元にするなら `NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL` を手で書き換える。ビルド時に埋め込まれ、`next.config` の画像の許可リストでも読むので、変えたら再ビルド / 開発サーバーの再起動
   - 任意: `STORAGE_PUBLIC_PREFIX` / `STORAGE_PRIVATE_PREFIX`（バケットの中の置き場の接頭辞）。使うなら手順 3 の前に置く（公開 URL に入る）
5. CORS: 新しい 2 バケットは手順 3 が設定する（追加の作業なし）。旧バケットの CORS が要るかの判定は [Storage の CORS 設定](../StorageのCORS設定（リモートメディア読み取りの基盤前提）.md)
6. 旧バケットの全拒否ルールの配備は Firebase のプロジェクトの作業: [firebase](firebase.md) 手順 5

## 人にしかできない場面

- 無し: バケットは手順 3 の命令がサービスアカウントの鍵で作る。請求先アカウント（カードの登録）はプロジェクトの作成の時に選ぶ = [gcpServiceAccount](gcpServiceAccount.md) の payment

## 確かめ方

- 定義の check: `pnpm ops storage setup -- --origin <アプリの公開 URL> --origin http://localhost:3000 --dry-run`（バケット名は env から読む）で全項目が「変更なし」になる
- アプリで画像を 1 つアップロードし、表示・削除できる。上流の既定では画像を上げる入口が閉じていることがある（利用者のアバターは user の設定 `avatarEnabled` が既定で off（値は `src/config/domains/user.config.ts` で上書きする）、管理画面の画像の欄は閉じた機能の中）。確かめの間だけアバターを開けて、マイページの /mypage/account でアップロード・表示・削除を見て、終わったら戻す

## 落とし穴

- 組織に属するプロジェクトで、組織のポリシー（`storage.publicAccessPrevention`・`iam.allowedPolicyMemberDomains`）が強制されていると、公開バケットに allUsers を付けられず止まる。公開を保留して組織の管理者に例外を相談する。個別の ACL や `makePublic` で回避しない（ポリシーの無い組織では allUsers がそのまま付いた）
- 既存のバケットの設定が食い違うと、スクリプトは上書きせず差分を表示して止まる。差分を手で直す
- `--origin` に `*` は使えない。末尾の `/` も付けない
- `NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL` を変えても再ビルドしないと、公開画像が古い配信元のまま / 許可リストで弾かれる
