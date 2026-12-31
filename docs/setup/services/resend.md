# Resend(メールの送信)

## 仕組み

- メールの口(選ぶ点 `mail`)の実装の 1 つ。根の選択表 `backend-selection.json` の `mail` が `resend` の時に使われ、セットアップ定義もその時に出る(Tier1 の版は `resend`)
- 送るのは `src/lib/mail` の `send()`。利用者へのメールは messaging の送信の入口(`messagingService.sendMessage`)を通ってここに届く
- 送信元のアドレスと名前は環境変数でなく設定 `src/config/lib/mail.config.ts` の `defaultFrom` / `defaultFromName`(上流は `@/business` の `mail` を写す)。そのアドレスのドメインを Resend で認証しておく
- 鍵が無いと送る時に `MailNotConfiguredError` を投げる(起動は止まらず、起動時の知らせに 1 行出る)。会員登録・パスワード再設定など必須の連絡は送れないと 500 になる
- 無料の枠: Free プランで 3,000 通/月・100 通/日・独自ドメイン 3 つまで(2026-11 時点の調べ、要確認)

## 持ち帰る値

- `RESEND_API_KEY` — 管理画面で発行して写す(how: console)・秘密(secret: true)

## 手順

1. https://resend.com でアカウントを作る(人がログインする)。チームが既にあれば作らずにそのチームを使う
2. 管理画面の Domains で送信元のドメインを足す。表示される DNS レコード(DKIM・SPF など)をドメインの DNS に足し、「Verify」で認証する
3. 管理画面の API Keys(https://resend.com/api-keys)で API キーを作り、`RESEND_API_KEY` として `.env.development` / `.env.production` に入れる。作成のダイアログの権限は Full access / Sending access の 2 つで、送るだけなら Sending access で足りる。キーは Add の後に 1 度だけ表示される: その場で env に入れる(チャットに出さない)
4. 送信元を `src/business/business.ts` の `mail.defaultFrom` / `mail.defaultFromName` で決める(2 で認証したドメインのアドレスにする。`src/config/lib/mail.config.ts` がこの値を写す)
5. 任意: 配達の事件(届いた・跳ね返った・苦情)を受けるなら、Webhooks に `https://<your-domain>/api/webhook/messaging/email/resend` を足し、表示される署名の秘密(`whsec_` で始まる)を `RESEND_WEBHOOK_SECRET` に入れる。無くても送信はできる(受け口が 503 を返すだけ)

- 公式の CLI `resend-cli`(bin `resend`、node ≥22)で API キーの作成・ドメインの追加と認証・webhook の作成もできる。ログインはブラウザか API キー

## 人にしかできない場面

- login: Resend のアカウント作成とログイン
- DNS の登録: ドメインの DNS の管理画面にレコードを足すのは、その DNS を持つ人

## 確かめ方

- `pnpm ops mail test-send`(対話式。対話なし: `pnpm ops mail test-send -- --to=<アドレス> --message=simple`)で 1 通送り、受信箱に届くかを見る
- 管理画面の Domains で送信元のドメインが Verified になっているか、Emails に送った 1 通が出ているか
- 受信箱を見ずに確かめる: Emails の 1 通の詳細に送った本文(HTML)が出る。会員登録のメールのリンクもここから辿れる(エージェントが確かめる時の道。リンクは使い捨ての秘密なので記録に写さない)

## 落とし穴

- 差出人の初めの値は例の `noreply@example.com`。直すのは `src/business/business.ts` の `mail.defaultFrom`(`/settle` の答えに `domain` があれば `noreply@<domain>` が入る)。`pnpm ops setup status` は API キーの有無だけを見るので、例のままでも「設定済み」と出る。そのまま送ると Resend が 403 で断り、会員登録とパスワード再設定のメールが届かず、画面には送れなかった誤りが出る
- ドメインを認証する前は送信元を Resend の試しのアドレス `onboarding@resend.dev` にすれば送れる。ただし届くのは Resend のアカウントのアドレスだけ(他の宛先は断られる)。会員登録の試しもそのアドレスでしかできない
- DNS の伝播に 24〜48 時間かかることがあり、直後は Verified と Pending を行き来する
- 届かない時: ドメインが Verified か・迷惑メールのフォルダ・管理画面の Emails の誤りを見る
- env `MAIL_PROVIDER` が残っていて選択表と食い違うと、送る前に `MailProviderMismatchError` で止まる。選ぶのは選択表だけ(`pnpm workflow backend-selection set mail resend`)
- `RESEND_WEBHOOK_SECRET` は任意の値。webhook を足したのに入れ忘れると受け口が 503 を返し、Resend が送り直し続ける
