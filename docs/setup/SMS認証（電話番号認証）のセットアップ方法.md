# SMS認証（電話番号認証）のセットアップ方法

SMS 認証の準備は、選択表 `backend-selection.json` の `phoneVerification` で選んだ実装で変わります。上流の版は `none`（使わない）なので、先に実装を選びます（`pnpm workflow backend-selection set phoneVerification <firebase | twilio>`）。`none` のまま機能 `phoneVerification` を開けると、番号の確認を始める所でエラーになります。

| 実装 | コードを作って照合する側 | 手順 |
| --- | --- | --- |
| `firebase` | Firebase | このドキュメント |
| `twilio` | このアプリ（Twilio は送るだけ） | [Twilio（SMS の送信）](services/twilio.md) |

お知らせを SMS で送る機能（messaging の送信チャンネル `sms`）は、どちらの実装を選んでも Twilio の値を使います。`firebase` を選んだリポも、開ける時は [Twilio の手順](services/twilio.md) が要ります。

ここから下は `firebase` を選んだ時の手順です。Firebase Phone Authentication を使い、Firebase Console と Google Cloud Console の両方で設定します。アプリのログインとパスワードには関わりません。

## 仕組み

1. **Firebase 側**: SMS の送信とコードの照合だけを受け持つ
   - 確認ごとに、アプリのログインとは別の一時的な Firebase のログインで確かめる
   - 電話番号はログインのアカウントに結ばない
   - 確認で新しく出来た電話番号だけのアカウントは、番号を保存した後にサーバーが消す

2. **自前DB側**: `phoneNumber` と `phoneVerifiedAt` を保存
   - ビジネスロジックでの信用度判定に使用
   - 1電話番号1アカウントの制約を管理

---

## 1. 前提条件

- Firebase プロジェクトが作成済みであること
- Firebase Authentication が有効化されていること
- Firebase プロジェクトが Blaze プラン（従量課金）であること
  - 電話認証は無料プラン（Spark）では利用できません
- Google Cloud Console へのアクセス権限があること

> Firebase SDK バージョンは v11 以上を推奨します。v11 以降では reCAPTCHA Enterprise による SMS 防御機能が有効化されます。

---

## 2. Firebase Console での設定

### 2.1 電話番号プロバイダの有効化

1. [Firebase コンソール](https://console.firebase.google.com/) で対象プロジェクトを開きます。
2. サイドバーから **Authentication** > **Sign-in method**（ログイン方法）タブを開きます。
3. プロバイダ一覧から **電話番号** をクリックします。
4. トグルスイッチを **有効** にします。
5. 「保存」をクリックして設定を保存します。

### 2.2 テスト用電話番号の登録（開発環境用）

開発・テスト環境では、実際に SMS を送信せずに認証フローをテストするため、テスト用電話番号を登録します。

1. **Authentication** > **Sign-in method** > **電話番号** の設定画面を開きます。
2. 「テスト用の電話番号（省略可）」セクションを展開します。
3. 以下の情報を入力します：
   - **電話番号**: E.164 形式で入力（例: `+81 90-1234-5678`）
   - **確認コード**: 6桁の任意の数字（例: `123456`）
4. 「追加」ボタンをクリックします。
5. 設定ダイアログを閉じて保存します。

> **注意**: テスト用電話番号は最大10件まで登録できます。本番環境では実際の SMS が送信されるため、テスト番号は開発時のみ使用してください。

### 2.3 承認済みドメインの確認

1. **Authentication** > **Settings**（設定）タブを開きます。
2. 「承認済みドメイン」セクションを確認します。
3. 以下のドメインが含まれていることを確認してください：
   - 開発で電話番号の確認を試す https のドメイン（下の注意）
   - `localhost`（ほかのログインの開発用。電話番号の確認には足りません）
   - 本番ドメイン（例: `example.com`）
   - Firebase のデフォルトドメイン（`<project-id>.firebaseapp.com`）

> **注意**: 開発でも、電話番号の確認は承認済みドメインに足した https のドメインで開いて試してください。`localhost` が一覧にあるだけでは足りません。
>
> - Firebase のドキュメントは、電話番号の認証に `localhost` を使えないとしています。
> - 2027-01-01 に試した時は、自動操作のブラウザで `localhost` から送ると `INVALID_APP_CREDENTIAL` で断られ、ふつうの Chrome で承認済みの https のドメインから送ると通りました。`localhost` と自動操作のブラウザのどちらが効いたのかは、分けて確かめていません。

### 2.4 SMS を送れる地域の設定（必須）

SMS は画面から Firebase に頼むので、アプリの送信の上限が効くのはアプリを通る送信だけです。宛先の地域は Firebase の側でも必ず絞ります。

1. **Authentication** > **Settings**（設定）タブを開きます。
2. SMS の地域のポリシー（SMS region policy）を開き、許可する地域だけを指定する方式（Allow）を選びます。
3. 必要な国だけを選んで保存します（上流の既定に合わせるなら日本だけ）。

新しい Firebase プロジェクトはどの地域も許可していないので、この設定をするまで SMS は送れません。公式の手順: [SMS の地域の設定](https://docs.cloud.google.com/identity-platform/docs/admin/sms-regions)

アプリの側の国の一覧（`src/config/domains/phoneVerification.config.ts` の `allowedCallingCodes`）と同じ国にします。国を足す時は両方を変えます。

---

## 3. Google Cloud Console での設定

### 3.1 reCAPTCHA Enterprise API の有効化

Firebase Phone Authentication では reCAPTCHA Enterprise を使用して不正利用を防止します。この API を有効化しないと `auth/invalid-app-credential` エラーが発生します。

1. [Google Cloud Console](https://console.cloud.google.com/) にアクセスします。
2. Firebase プロジェクトと同名の GCP プロジェクトを選択します。
3. 左側メニューから **セキュリティ** > **reCAPTCHA Enterprise** を開きます。
   - または検索バーで「reCAPTCHA Enterprise」を検索します。
4. 「API を有効にする」または「有効にする」ボタンをクリックします。
5. API が有効化されるまで数秒待ちます。

> **補足**: reCAPTCHA Enterprise API は従量課金制ですが、月間1万件までの評価は無料枠に含まれます。詳細は [reCAPTCHA Enterprise の料金](https://cloud.google.com/recaptcha-enterprise/pricing) を確認してください。

---

## 4. アプリ側の設定

### 4.1 環境変数の確認

画面の側は Firebase の公開の設定、サーバーの側はサービスアカウントの鍵を使います。この 7 つが要ります。

確認すべき環境変数：
```
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
MY_SERVICE_ACCOUNT_KEY
```

### 4.2 reCAPTCHA コンテナの配置

アプリケーション内で reCAPTCHA の invisible モードを使用するため、DOM 内に reCAPTCHA 用のコンテナ要素が必要です。コンテナ（ID `phone-verification-recaptcha`）は、機能 `phoneVerification` を開けると画面の根に自動で置かれます。

---

## 5. トラブルシューティング

### 5.1 `auth/invalid-app-credential` エラー

**原因**: reCAPTCHA Enterprise API が有効化されていない、または reCAPTCHA の初期化に失敗している。

**解決方法**:
1. Google Cloud Console で reCAPTCHA Enterprise API が有効になっているか確認
2. ブラウザのキャッシュをクリアしてページを再読み込み
3. 開発環境の場合、テスト用電話番号が正しく登録されているか確認

### 5.2 `Failed to initialize reCAPTCHA Enterprise` エラー

**原因**: reCAPTCHA Enterprise の初期化に失敗している。

**解決方法**:
1. reCAPTCHA Enterprise API が有効化されているか確認
2. Firebase Authentication の承認済みドメインに現在のドメインが含まれているか確認
3. Firebase SDK のバージョンが v11 以上であることを確認

### 5.3 SMS が届かない

**原因**: 以下のいずれかが考えられます。

- テスト用電話番号を使用している（テスト番号には実際の SMS は送信されない）
- 電話番号の形式が正しくない
- SMS 送信クォータの上限に達している
- 宛先の国が、SMS を送れる地域の設定（2.4）に入っていない

**解決方法**:
1. 本番テスト時は実際の電話番号を使用
2. 電話番号を E.164 形式（`+819012345678`）で入力しているか確認
3. Firebase コンソールで SMS 送信ログを確認

### 5.4 「この電話番号は既に使用されています」エラー

**原因**: 別のユーザーが同じ電話番号を保存している（自前 DB の `phoneNumber`。Firebase に残っている番号は関係しない）。

**解決方法**:
- 本テンプレートでは1つの電話番号は1つのアカウントにのみ紐付け可能な仕様です
- テスト時は異なる電話番号を使用するか、既存の認証情報をリセット

---

## 6. 本番環境での注意事項

### 6.1 SMS 送信クォータ

- 新規プロジェクトのデフォルトクォータは **1日あたり1,000件**
- クォータを増やすには Identity Platform へのアップグレードが必要
- Firebase コンソールの Authentication 画面上部に表示されるバナーから申請可能

### 6.2 コスト管理

- SMS 送信には通信キャリアへの送信料がかかります
- 国・地域によって料金が異なります（日本国内は比較的安価）
- [Firebase Phone Auth の料金](https://firebase.google.com/pricing) で最新情報を確認してください

### 6.3 不正利用対策

- reCAPTCHA Enterprise による自動防御が有効
- 異常な送信パターンは Firebase により自動的にブロックされる場合があります
- アプリは、コードを送る前に宛先の国と回数を確かめます。初めの値は次のとおりです（変え方: `src/domains/core/phoneVerification/README.md` の Extension）
  - 送れるのは日本の番号だけ
  - 同じ番号へは 60 秒に 1 回、24 時間に 5 回まで
  - 1 人の利用者は 24 時間に 10 回まで、同じ IP からは 1 時間に 100 回まで
- `firebase` を選んだ時、この上限が効くのはアプリを通る送信だけです。SMS を送れる地域の設定（2.4）を必ず行ってください
- サーバーがコードを作って送る形の実装（`twilio`）なら、全部の送信がアプリの上限を通ります

---

## 7. 設定チェックリスト

セットアップ完了後、以下の項目を確認してください：

- [ ] 選択表の `phoneVerification` が `firebase`(`pnpm workflow backend-selection set phoneVerification firebase`)
- [ ] 機能 `phoneVerification` を開けた(`pnpm ops features set phoneVerification on`。上流の既定は閉。中身は `src/domains/core/phoneVerification/README.md`)
- [ ] Firebase Authentication で電話番号プロバイダが有効
- [ ] Google Cloud Console で reCAPTCHA Enterprise API が有効
- [ ] 承認済みドメインに本番ドメインと、開発で電話番号の確認を試す https のドメインが含まれている（`localhost` だけでは足りない。2.3）
- [ ] SMS を送れる地域を必要な国だけにした（2.4。アプリの `allowedCallingCodes` と同じ国）
- [ ] 開発環境用のテスト電話番号が登録されている
- [ ] テスト用電話番号で認証フローが完了することを確認
- [ ] データベースに `phoneNumber` と `phoneVerifiedAt` が正しく保存されることを確認

---

## 関連ドキュメント

- [Twilio（SMS の送信）](services/twilio.md)
- [Firebase（認証のクライアント）](services/firebase.md)
- [GCP のサービスアカウントの鍵](services/gcpServiceAccount.md)
- [Firebase Phone Authentication 公式ドキュメント](https://firebase.google.com/docs/auth/web/phone-auth)
