# docs/setup

## Overview

外部サービス(DB・認証・メール・ファイルの置き場・外部ログインなど)を使えるようにする手順の置き場。人が管理画面で行う設定と、env に持ち帰る値を書く。

- `services/` = セットアップ定義 1 つに 1 ページ。ページ名 = 定義の名前(`<持ち主>/plugs/setupServices/<名前>.ts` のファイル名)= 定義の `guide`(`docs/setup/services/<名前>.md`)
- 上の段 = サービスをまたぐ文書(1 つの定義に収まらない設定、立ち上げの通し手順)
- セットアップ定義(`src/lib/setup` の増設点 `setupServices`)はページを指すだけで、画面の手順はページが持つ

## Usage

### サービスのページ(services/)

見出しは 6 つで、この順に固定(書くことが無い見出しは「なし」):
`## 仕組み` / `## 持ち帰る値`(定義の env の名前と how・secret をそのまま)/ `## 手順` / `## 人にしかできない場面` / `## 確かめ方` / `## 落とし穴`

常に出るセットアップ定義:

- [neon](services/neon.md) — Neon(PostgreSQL のデータベース)
- [jwt](services/jwt.md) — JWT の署名の秘密(ログインの session)
- [encryption](services/encryption.md) — 暗号化の鍵(連携の鍵などを DB に暗号化して保存)
- [unsubscribe](services/unsubscribe.md) — 配信停止のリンクの署名の秘密
- [appBaseUrl](services/appBaseUrl.md) — アプリの公開 URL(APP_BASE_URL)
- [cron](services/cron.md) — 定期処理の呼び出しの秘密(CRON_SECRET)
- [gcpServiceAccount](services/gcpServiceAccount.md) — GCP のサービスアカウントの鍵
- [gcs](services/gcs.md) — Google Cloud Storage(ファイルの置き場)

選択表 `backend-selection.json` で選んだ実装で出る定義(firebase・resend・sendgrid・smtp・twilio。見る・選ぶ: `pnpm workflow backend-selection show` / `set`、[README](../../scripts/workflow/backend-selection/README.md))と、使うと決めた時の定義(google・line・x、外部ログイン / googleTag・clarity、アクセス解析):

- [firebase](services/firebase.md) — Firebase。口 `phoneVerification` で `firebase` を選んだ時に出る。チャットを開く時も要る。ログインには要らない
- [firebasePasswordHash](services/firebasePasswordHash.md) — Firebase から持ち込んだパスワードの鍵(持ち込んだ人が残っているリポだけ)
- [resend](services/resend.md) — Resend(メールの送信)。会員登録とパスワード再設定の前に、送り元のドメインの認証が要る
- [sendgrid](services/sendgrid.md) — SendGrid(メールの送信)。同上
- [smtp](services/smtp.md) — SMTP(メールの送信)。業者やレンタルサーバーのメールから送る。届かなかった・開かれた等の知らせは受け取れない
- [twilio](services/twilio.md) — Twilio(SMS の送信)。電話番号の確認で `twilio` を選んだ時か、お知らせの SMS(messaging の設定 `channels.sms`)を開けた時に出る
- [google](services/google.md) — Google のログイン(OAuth)
- [line](services/line.md) — LINE のログイン
- [x](services/x.md) — X のログイン(OAuth 2.0)
- [googleTag](services/googleTag.md) — Google タグ(アクセス解析 GA4 と Google 広告の成果)。アクセス解析の全体の手順
- [clarity](services/clarity.md) — Microsoft Clarity(画面の録画)

### サービスをまたぐ文書(上の段)

- [新規プロジェクトの立ち上げ_フォークからデプロイまで](新規プロジェクトの立ち上げ_フォークからデプロイまで.md) — fork の立ち上げの通し手順
- [SMS認証（電話番号認証）のセットアップ方法](SMS認証（電話番号認証）のセットアップ方法.md) — 電話番号の確かめ(phoneVerification)の実装ごとの手順の案内と、firebase(Firebase Phone Auth)の手順
- [StorageのCORS設定（リモートメディア読み取りの基盤前提）](StorageのCORS設定（リモートメディア読み取りの基盤前提）.md) — バケットの CORS(storage・storageCors・seamlessVideo)

## Extension

- fork が足したセットアップ定義のページは同じ `services/<定義の名前>.md` に置き、この README の一覧に 1 行足す
- 定義の `guide` はこの置き場と名前に合わないと `pnpm check extensions` が止める(`scripts/structure/extensions/setupServices.mjs`)

## Related

- `src/lib/setup/README.md` — セットアップ定義の型と増設点
- `scripts/operations/setup/` — `pnpm ops setup env`(env ファイルを作り、手元で作る秘密を埋める)
