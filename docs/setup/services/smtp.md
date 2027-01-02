# SMTP(メールの送信)

## 仕組み

- メールの口(選ぶ点 `mail`)の実装の 1 つ。根の選択表 `backend-selection.json` の `mail` を `smtp` にした時に使われ、セットアップ定義もその時に出る(Tier1 の版は `resend`)
- SMTP で送れる業者やレンタルサーバーのメールアカウントなら、どこからでも送れる。迷ったら [resend](resend.md) か [sendgrid](sendgrid.md) を選ぶ(下の「できない事」が無い)
- 送信元のアドレスと名前は環境変数でなく設定 `src/config/lib/mail.config.ts` の `defaultFrom` / `defaultFromName`(上流は `@/business` の `mail` を写す)
- 暗号化は必須。port 465 は最初から TLS、ほかの port は STARTTLS で、サーバーが暗号化に応じなければ利用者名も本文も送らずに止まる。証明書も確かめる(自己署名の証明書のサーバーには送れない)
- env が足りないと送る時に `MailNotConfiguredError` を投げる(起動は止まらず、起動時の知らせに 1 行出る)。会員登録・パスワード再設定など必須の連絡は送れないと 500 になる
- できない事
  - 届かなかった・開かれた・苦情などの知らせ(webhook)は受け取れない。分かるのは「サーバーが受け付けた」まで。届かなかった知らせは、送信元のアドレスの受信箱にメールで来る事がある
  - 冪等の鍵とタグは捨てる。送っている途中で切れて受け付けたか分からない 1 通は、二重に送らないために自動で送り直さない
  - 1 通ごとにつなぎ直すので、大量の一斉送信は Resend や SendGrid より遅い

## 持ち帰る値

- `SMTP_HOST` — サーバーの名前。業者の案内にある送信(SMTP)サーバーを写す(how: console)・秘密でない(secret: false)
- `SMTP_PORT` — 任意。無ければ 587。465 だけの業者では `465` を入れる(how: console)・秘密でない(secret: false)
- `SMTP_USER` — 利用者名。メールアドレスのことが多いが、業者ごとに決まった字のこともある(how: console)・秘密でない(secret: false)
- `SMTP_PASSWORD` — パスワードか、業者が発行する SMTP 用の鍵(how: console)・秘密(secret: true)

## 手順

1. 業者の管理画面で、送信に使うメールアカウントか SMTP 用の鍵を作る(人がログインする)
2. 業者の案内に従い、送信元のドメインの DNS に SPF・DKIM などのレコードを足す。無いと迷惑メールに入りやすい
3. 上の値を `.env.development` / `.env.production` に入れる(チャットに出さない)
4. 選択表を `smtp` にする: `pnpm workflow backend-selection set mail smtp`
5. env `MAIL_PROVIDER` の行を、`.env.development` / `.env.production` と配備先から消す。`smtp` と書き換えても止まる(読める値は `resend` と `sendgrid` だけ)
6. 送信元を `src/business/business.ts` の `mail.defaultFrom` / `mail.defaultFromName` で決める(1 のアカウントで送ってよいアドレスにする。`src/config/lib/mail.config.ts` がこの値を写す)

業者ごとの例(2027-01 時点の調べ、変わりうるので公式の案内で確かめる):

| 業者 | SMTP_HOST | port | SMTP_USER / SMTP_PASSWORD | 制限 |
| --- | --- | --- | --- | --- |
| [さくらのレンタルサーバ](https://help.sakura.ad.jp/mail/2114/) | 初期ドメイン(`<名前>.sakura.ne.jp`) | 587・465 | メールアドレス / そのパスワード | [15 分に約 100 通(ビジネスは約 250 通)](https://help.sakura.ad.jp/rs/2251/) |
| [エックスサーバー](https://www.xserver.ne.jp/manual/man_mail_setting.php) | サーバーのホスト名 | 587・465 | メールアドレス / そのパスワード | [1 時間 1,500 通・1 日 15,000 通が目安](https://www.xserver.ne.jp/manual/man_mail_spec.php)、[国外からの SMTP は既定で拒否](https://www.xserver.ne.jp/manual/man_mail_smtpsecurity.php) |
| [Amazon SES](https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html) | `email-smtp.ap-northeast-1.amazonaws.com`(東京) | 587・465 | SMTP 用に作る資格(AWS の鍵とは別) | 申請の前は 1 日 200 通 |
| [Google Workspace・Gmail](https://support.google.com/accounts/answer/185833) | `smtp.gmail.com` | 587・465 | メールアドレス / アプリ パスワード(普段のパスワードは不可) | [Workspace は 1 日 2,000 通](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace) |
| [Resend](https://resend.com/docs/send-with-smtp) | `smtp.resend.com` | 587・465 | `resend` / API キー | 実装 `resend` と同じ |

## 人にしかできない場面

- login: 業者の管理画面へのログイン、アカウントと鍵の作成
- DNS の登録: ドメインの DNS の管理画面にレコードを足すのは、その DNS を持つ人

## 確かめ方

- `pnpm ops mail test-send`(対話式。対話なし: `pnpm ops mail test-send -- --to=<アドレス> --message=simple`)で 1 通送り、受信箱に届くかを見る。道具は選択表の実装で送るので、4 と 5 の後に試す。env が足りなければ、足りない名前を出して送る前に止まる
- 「送信完了」はサーバーが受け付けた印で、届いた印ではない。必ず受信箱を見る
- 配備先からも 1 通送る(手元からは送れて、配備先からは断られる業者がある)

## 落とし穴

- 手元では送れるのに配備先で送れない: 国外や海外の事業者の IP からの接続を断る業者がある(エックスサーバーなど)。管理画面で制限を外すか、別の業者にする
- 配備先の側が port を塞いでいる事がある。[Vercel](https://vercel.com/kb/guide/sending-emails-from-an-application-on-vercel) は 25 だけを塞ぎ、465 と 587 は通る
- Microsoft 365 の利用者名とパスワードでの送信は[廃止が進んでいる](https://techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835)。この実装は OAuth に対応しないので、新しく選ばない
- `SMTP_PORT` が番号でないと、足りない名前として `SMTP_PORT` が出る
- 465 の port に 587 のつもりでつなぐ(逆も)と、時間切れで止まる。暗号化の始め方は port の番号で決まり、465 だけが最初から TLS
- 送信元のアドレスがアカウントと違うと、断るか送信元を書き換える業者がある
- 差出人の初めの値は例の `noreply@example.com`。例のままなら `pnpm ops setup status` は env が揃っていても「未設定」と出し、内訳に直す所を出す
- 一斉送信で業者の上限を超えると、残りは断られる。一時の断り(4xx)は後で送り直し、恒久の断り(5xx)は送り直さない
- env `MAIL_PROVIDER` が残っていると、送る前に `MailProviderMismatchError` で止まる
