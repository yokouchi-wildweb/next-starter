# SendGrid(メールの送信)

## 仕組み

- メールの口(選ぶ点 `mail`)の実装の 1 つ。根の選択表 `backend-selection.json` の `mail` を `sendgrid` にした時に使われ、セットアップ定義もその時に出る(Tier1 の版は `resend`)
- 選ぶ: `pnpm workflow backend-selection set mail sendgrid`。`send()` は選んだ 1 つの実装だけを呼び、選ばない実装の SDK は読まない
- 送信元のアドレスと名前は環境変数でなく設定 `src/config/lib/mail.config.ts` の `defaultFrom` / `defaultFromName`(上流は `@/business` の `mail` を写す)。SendGrid の側でその送信元を認証しておく
- 鍵が無いと送る時に `MailNotConfiguredError` を投げる(起動は止まらず、起動時の知らせに 1 行出る)。会員登録・パスワード再設定など必須の連絡は送れないと 500 になる

## 持ち帰る値

- `SENDGRID_API_KEY` — 管理画面で発行して写す(how: console)・秘密(secret: true)

## 手順

1. https://sendgrid.com でアカウントを作る(人がログインする。作成の時に本人確認がある、要確認)
2. 送信元を認証する: Settings の Sender Authentication でドメインを認証する(表示される DNS レコードをドメインの DNS に足す)。ドメインを使えない間は単一の送信元の認証(Single Sender)でも送れる(要確認)
3. Settings の API Keys(https://app.sendgrid.com/settings/api_keys)で API キーを作り(権限は Mail Send があれば足りる、要確認)、`SENDGRID_API_KEY` として `.env.development` / `.env.production` に入れる。キーは作った時に 1 度だけ表示される
4. 選択表を `sendgrid` にする: `pnpm workflow backend-selection set mail sendgrid`
5. 送信元を `src/business/business.ts` の `mail.defaultFrom` / `mail.defaultFromName` で決める(2 で認証したドメインのアドレスにする。`src/config/lib/mail.config.ts` がこの値を写す)
6. 任意: 配達の事件を受けるなら、Event Webhook の送り先に `https://<your-domain>/api/webhook/messaging/email/sendgrid` を足して署名を有効にし、表示される検証の公開鍵を `SENDGRID_WEBHOOK_PUBLIC_KEY` に入れる。無くても送信はできる(受け口が 503 を返すだけ)

## 人にしかできない場面

- login: SendGrid のアカウント作成とログイン
- identity: アカウント作成の時の本人確認
- DNS の登録: ドメインの DNS の管理画面にレコードを足すのは、その DNS を持つ人

## 確かめ方

- `pnpm ops mail test-send`(対話式。対話なし: `pnpm ops mail test-send -- --to=<アドレス> --message=simple`)で 1 通送り、受信箱に届くかを見る。道具は選択表の実装で送るので、4 の後に試す
- 管理画面の Activity に送った 1 通が出ているか

## 落とし穴

- 差出人の初めの値は例の `noreply@example.com`。直すのは `src/business/business.ts` の `mail.defaultFrom`(`/settle` の答えに `domain` があれば `noreply@<domain>` が入る)。`pnpm ops setup status` は API キーの有無だけを見るので、例のままでも「設定済み」と出る。そのまま送ると SendGrid が断り、会員登録とパスワード再設定のメールが届かず、画面には送れなかった誤りが出る
- 選択表を `sendgrid` にせず鍵だけ入れても使われない(`resend` のまま送り、`RESEND_API_KEY` が無いと止まる)
- env `MAIL_PROVIDER` が残っていて選択表と食い違うと、送る前に `MailProviderMismatchError` で止まる。選ぶのは選択表だけ
- 送信元の認証が済んでいないと SendGrid が送信を断る
- `SENDGRID_WEBHOOK_PUBLIC_KEY` は任意の値。webhook を足したのに入れ忘れると受け口が 503 を返す
