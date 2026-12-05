# 配信停止のリンクの署名の秘密

セットアップ定義 `unsubscribe`(`src/domains/core/messaging/plugs/setupServices/unsubscribe.ts`、常に出る)の手順。メールの配信停止のリンクに署名する秘密を env に置く。

## 仕組み

- 送るメールに、ログイン不要の配信停止のリンクを付ける: ヘッダの One-Click(`/api/messaging/unsubscribe` へ POST、RFC 8058)と本文のリンク(確認のページ `/unsubscribe`)
- リンクの `token` = 止めるカテゴリー・送信チャンネル・受信者を運ぶ中身 + `MESSAGING_UNSUBSCRIBE_SECRET` による HMAC-SHA256 の署名(`src/domains/core/messaging/services/server/unsubscribe/token.ts`)
- 鍵が無い時: トークンを作れないので、好みに従うメール(種別 promotion・activity)は送る口が明示の失敗にする。届いたトークンも通さない
- リンクの住所は `getAppBaseUrl()` から作る([appBaseUrl](appBaseUrl.md))
- 外部サービスは無い。値は手元で乱数から作る

## 持ち帰る値

- `MESSAGING_UNSUBSCRIBE_SECRET` — 手元で作る(how: generated)・秘密(secret: true)

## 手順

1. `pnpm ops setup env` を打つ。`.env.development` と `.env.production` に、ファイルごとに別の乱数(32 バイトの base64url)を書く
   - 既にファイルがあれば上書きしない。この鍵が無いか空の時だけ足す(上流を取り込んで鍵が増えた後も、打てば足りない鍵が入る)
   - 作った値は画面に出さない
2. 本番: `.env.production` の値をホスティング側の環境変数にも置く(Vercel なら `pnpm ops vercel env-add MESSAGING_UNSUBSCRIBE_SECRET production`)

## 人にしかできない場面

なし

## 確かめ方

- env ファイルに `MESSAGING_UNSUBSCRIBE_SECRET=` の行があり、値が空でない
- 宣伝やお知らせのメールを 1 通送り、本文の配信停止のリンクを開くと確認のページが出る(`/devcheck` の配信停止のページ)

## 落とし穴

- 値を変えると、送ったメールの配信停止のリンクが全部無効になる(押しても止まらない)。入れ替えは漏れた時だけにする
- 鍵が空のままだと、宣伝・お知らせのメールが黙って届かないのではなく、送る口が失敗を返す。送信の記録で気づける
- 本番のリンクの住所は `APP_BASE_URL` から作る。本番の URL を置き忘れると localhost のリンクになる([appBaseUrl](appBaseUrl.md) の落とし穴)
