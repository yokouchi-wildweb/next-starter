# GCP のサービスアカウントの鍵

セットアップ定義: `src/lib/firebase/plugs/setupServices/gcpServiceAccount.ts`。ファイルの置き場（ストレージ）が常に開いているので、どのリポにも出る。この定義を先に済ませてから [firebase](firebase.md)・[gcs](gcs.md) へ進む。

## 仕組み

- 箱の関係
  - GCP プロジェクト: 課金・IAM・バケットを持つ単位。Firebase を使うなら Firebase のプロジェクトと同じ物（同じ ID）
  - 請求先アカウント（課金アカウント）: プロジェクトに紐付けて支払う。自前のバケットを作るには必須（[gcs](gcs.md)）
  - サービスアカウント: プロジェクトの中の「サーバー用の利用者」。人ではなくアプリが名乗る。IAM のロールを付けて、できることを決める
  - 鍵: サービスアカウントとして名乗るための JSON（`project_id`・`client_email`・`private_key` など）。これが持ち帰る値
- 値の読み手: lib `src/lib/firebase` のサーバー側だけ（上書き `src/config/lib/firebase.config.ts` の `serviceAccountKey`、Admin を使う時に毎回読む）。Firebase Admin SDK の初期化に使い、ストレージ（GCS）の読み書きも Admin SDK を通る
- 選択表で `auth` に `local` を選び、Firebase の画面側を使う機能（chatRoom・phoneVerification など）を閉じたリポでも、ストレージにこの鍵が要る。その場合、Firebase を足していない素の GCP プロジェクトのサービスアカウントでも、コードの上では動く（要確認: 実地で未確認）
- 未設定なら Admin を使う所で `FirebaseNotConfiguredError("server")`、ストレージの経路は 500（`backend_not_configured`）。起動はする

## 持ち帰る値

| 名前 | 手に入れ方 | 秘密 |
|---|---|---|
| `MY_SERVICE_ACCOUNT_KEY` | console | はい |

- 形: ダウンロードした鍵の JSON をそのまま 1 つの値にする（例 `MY_SERVICE_ACCOUNT_KEY='{"type":"service_account",...}'`）。改行や文字列の外の空白は読む側（`normalizeJsonString`）が取り除くので、複数行のまま貼ってもよい。`private_key` の中の `\n` はそのまま残す
- 置き場: `.env.development`・`.env.production` と、Vercel の環境変数（秘密の値はホスティング側に置くのを推奨）

## 手順

### 1. プロジェクトと課金

1. [GCP コンソール](https://console.cloud.google.com) でプロジェクトを作る。Firebase を使うなら [firebase](firebase.md) の手順 1 で作るプロジェクトをそのまま使う（同じ物）
2. 「お支払い」で請求先アカウントを作り、プロジェクトに紐付ける（ファイルの置き場に要る。後で紐付けても Firebase の既定バケット名などは変わらない）

### 2. サービスアカウントと鍵

1. [サービスアカウントのページ](https://console.cloud.google.com/iam-admin/serviceaccounts) を開く
   - Firebase を足したプロジェクトなら、Firebase が用意した管理用のサービスアカウント（`firebase-adminsdk-…@<project-id>.iam.gserviceaccount.com`）を使ってよい。Firebase コンソールの「プロジェクトの設定」→「サービスアカウント」→「新しい秘密鍵の生成」でも同じ鍵が出る
   - 素の GCP プロジェクトなら「サービスアカウントを作成」で 1 つ作る
2. サービスアカウントを選び、「鍵」→「鍵を追加」→「新しい鍵を作成」→ JSON（要確認: タブとボタンの名前）
3. ダウンロードされた JSON を持ち帰る値の形で env に入れる。ファイルはリポの外に安全に保管するか、入れた後に消す

### 3. IAM のロールを付ける

2024 年 5 月以降の新しいプロジェクトでは、既定のサービスアカウントにロールが自動では付かない。手で付ける。

最初に付けるロール（開発の初期はこの 3 つ。本番の前に絞り込むのが現実的）:

| ロール | 要る理由 |
|---|---|
| Service Usage ユーザー（`roles/serviceusage.serviceUsageConsumer`） | プロジェクトの Google API（Identity Toolkit など）を呼ぶ前提の権限 |
| Firebase 管理者（`roles/firebase.admin`） | Admin SDK の認証ユーザーの操作・Firestore の読み書き（Firebase を使うリポ） |
| Storage 管理者（`roles/storage.admin`） | `pnpm ops storage setup` のバケットの作成・IAM・公開アクセス防止・CORS の設定と、アプリのオブジェクトの読み書き（[gcs](gcs.md)） |

- 付け方: GCP コンソールの「IAM と管理」→「IAM」でサービスアカウントのメールに付ける。または プロジェクトのオーナーの資格で:

  ```bash
  gcloud projects add-iam-policy-binding <project-id> --member=serviceAccount:<鍵の client_email> --role=roles/storage.admin
  ```

  gcloud が手元に無ければ GCP コンソールの Cloud Shell で動く
- `pnpm ops storage setup` は Storage 管理者が足りないと、値を埋めたこの 1 行と IAM ページの URL を表示して止まる（スクリプトは付与しない）
- 最小権限にしたい時の分け方（参考）

  | 対象 | ロール |
  |---|---|
  | Firestore | `roles/datastore.user`（または `roles/datastore.owner`） |
  | Firebase Authentication | `roles/firebaseauth.admin` |
  | Firebase のルール | `roles/firebaserules.admin` |
  | バケットの作成をしない運用 | Storage 管理者より狭くするにはカスタムロール（`scripts/operations/storage/README.md`「サービスアカウントへの役割の付与」） |

- 参考: [Firebase の定義済みロール](https://firebase.google.com/docs/projects/iam/roles-predefined)・[IAM のロール](https://cloud.google.com/iam/docs/understanding-roles)

## 人にしかできない場面

- login: GCP コンソール（Google アカウント）へのログイン、プロジェクトの作成、`gcloud auth login`（ロールの付与はオーナーの資格で行う）
- payment: 請求先アカウントの作成とカードの登録

## 確かめ方

- `pnpm ops storage setup -- --pub <公開バケット> --priv <非公開バケット> --origin <Origin> --dry-run` が権限の不足を言わずに予定を表示する（読み取りだけで何も変えない）
  - HTTP 403 で止まる: ロールが足りない（手順 3、反映に 1〜2 分かかることがある）
  - HTTP 401 で止まる: 鍵そのものが無効・失効。発行し直す
- Firebase を使うリポは、ログインの後にサーバー側の操作（管理画面のユーザー一覧など）が権限エラーにならない

## 落とし穴

- 鍵をリポにコミットしない。チャットにも貼らない（共有はパスワード管理の道具や Secret Manager など安全な経路で）
- 鍵は自動では入れ替わらない。権限の変更やメンバーの離脱の時は発行し直し、古い鍵を無効にする
- サービスアカウントは自分にロールを付けられない。付与はプロジェクトのオーナーが行う
- 組織に属するプロジェクトでは、組織のポリシーで鍵の作成が禁じられていることがある（要確認: `iam.disableServiceAccountKeyCreation`、組織の管理者に相談）
