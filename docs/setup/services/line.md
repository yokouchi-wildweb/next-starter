# LINE のログイン

## 仕組み

### 箱の関係

LINE の準備は箱が多く、名前が似ている。上から順に入れ子になる(画面の名前・必須かどうかは 2026-12 時点の理解、要確認)。

- LINE ビジネス ID — LINE の事業者向けの道具(LINE Developers・LINE Official Account Manager・LINE Business Manager)に入るためのログインの身元。個人の LINE アカウントかメールアドレスで作る。作るのは最初のログインの画面
- ビジネスマネージャーの組織 — LINE Business Manager の中の会社・団体の単位。公式アカウントや広告のアカウントを束ねて、権限を人に配る。公式アカウントを作る時に組織を選ぶ・作る場面がある(要確認)。ログインの道(LINE Login チャネル)だけなら直接は触らない
- プロバイダー — LINE Developers Console の箱。チャネルの持ち主(サービスを出す会社・個人)。**利用者の ID(`sub`)はプロバイダーごとに違う**: 同じ人でもプロバイダーが違えば別の ID になる。作るのは LINE Developers Console(https://developers.line.biz/console/)
- チャネル — プロバイダーの中に作る、アプリが LINE と話す口。ログインは「LINE Login チャネル」(チャネル ID とチャネルシークレットを持つ)。通知・Bot の「Messaging API チャネル」は公式アカウントから作る別のチャネル
- 公式アカウント — 利用者が友だち追加する LINE のアカウント。作るのは LINE Official Account Manager。Messaging API を有効にする時にプロバイダーを選び、そのプロバイダーの中に Messaging API チャネルができる(一度選んだプロバイダーは変えられない、要確認)

### どの単位で分けるか

- プロバイダーは「利用者の ID を共有したい範囲」で 1 つ: 1 つのサービスのログインのチャネルと通知のチャネルは同じプロバイダーに置く(ログインした人と友だち追加した人を同じ ID で結べる。LINE Login チャネルと公式アカウントのリンク・友だち追加の `bot_prompt` も同じプロバイダーが前提)
- 別のサービス(別の fork)は別のプロバイダーにする。利用者の ID がサービスをまたいで結ばれない
- 本番と開発でチャネルを分けるかは任意。同じプロバイダーに置けば利用者の ID は同じになる

### アプリの側

- lib authBackend の増設点 `connectionProviders` の項目 `line`(`src/lib/line`)。用途 `login`(サインイン・サインアップ、範囲 `openid profile email`)と `notify`(ログイン中の利用者に LINE の通知をつなぐ、友だち追加の `bot_prompt` つき)
- スイッチは無い: `LINE_LOGIN_CHANNEL_ID`・`LINE_LOGIN_CHANNEL_SECRET`・`LINE_PROVIDER_ID` の 3 つがそろった時だけ項目が出る。どれかが空ならボタンが出ず、開始・戻りの住所は 404。セットアップの状況(pnpm ops setup status)は、認証の設定 connections で提供元 line の用途(ログイン・通知)が 1 つでも開いていれば「要る」と出す(鍵がどこにも 1 つも無ければ「未使用」で案内だけ、一部だけなら未設定、どれも閉なら対象外)
- 身元の発行元は `https://access.line.me#provider=<LINE_PROVIDER_ID>`: プロバイダーごとに `sub` が違うので、プロバイダーの ID を身元の字面に入れる。**後からプロバイダーを替えると、前のプロバイダーでつないだ人とは結ばれない**
- コールバックの URL = `APP_BASE_URL` + `/api/auth/connections/line/callback`(用途 login・notify とも同じ)。開始と交換の両方で同じ式で作るので、`APP_BASE_URL` を先に決める(セットアップ定義の after: appBaseUrl)
- ID トークンはチャネルシークレットで HS256 として検証する(ウェブの認可コードのフローの ID トークンは HS256。ES256 + JWKS は SDK・LIFF・ネイティブ用)。上流で直し済み(0f159d073 で HS256 に)
- LINE Login は無料

## 持ち帰る値

- `LINE_LOGIN_CHANNEL_ID` — LINE Login チャネルの Basic settings で写す(how: console)・秘密でない(secret: false)
- `LINE_LOGIN_CHANNEL_SECRET` — LINE Login チャネルの Basic settings で写す(how: console)・秘密(secret: true)
- `LINE_PROVIDER_ID` — プロバイダーの設定の画面で写す(how: console)・秘密でない(secret: false)

## 手順

1. https://developers.line.biz/console/ に LINE ビジネス ID でログインする(初回は開発者の登録として名前とメールを入れる、要確認。登録の済んだアカウントでは登録の画面は出ない)
2. プロバイダーを作る(既にサービスのプロバイダーがあればそれを使う。「どの単位で分けるか」)。プロバイダーの ID を `LINE_PROVIDER_ID` に入れる(プロバイダーの画面の URL `/console/provider/<ID>` の数字、設定の画面にも出る)
3. プロバイダーの中に「LINE Login」のチャネルを作る。必須の欄: 会社・個人の国(Not set から選ぶ)・チャネル名(20 字まで)・説明・App types(Web app)・メール(既定でログインしている人のアドレス)・LINE Developers Agreement への同意(人の手)。Require two-factor authentication は既定の ON のまま
4. チャネルの LINE Login タブの Callback URL の Edit で足す:
   - 本番: `https://<your-domain>/api/auth/connections/line/callback`
   - ローカル開発: `http://localhost:3000/api/auth/connections/line/callback`(http のまま受け付けられた、2026-12-04 実地)
5. Basic settings の OpenID Connect の「Email address permission」で Apply する: 同意 2 つ + 取得と用途を示す画面のスクショ 1 枚。Submit の直後に Applied になり、Permissions に `OC_EMAIL` が出た(待ちなし、開発中のチャネル、2026-12 実地)。**この申請をせずにチャネルを使うと新規登録が `email_required` で止まる**
   - スクショ: サイトの `/privacy-policy` の「取得する情報の種類」「情報の利用目的」の節(メールを取ることと目的が読める所)で通った。外部ログイン専用の節は無くてよかった
   - エージェントがブラウザ(Playwright の Chromium など)で撮る時、日本語のフォントが無いと文字が豆腐になる。撮る時だけ Noto Sans JP などを読み込ませる
6. Basic settings のチャネル ID とチャネルシークレットを `LINE_LOGIN_CHANNEL_ID` / `LINE_LOGIN_CHANNEL_SECRET` として `.env.development` / `.env.production` に入れる
7. 開発中のチャネルにログインさせたい人がいれば Roles で Tester に招待する(開発中は Admin / Tester だけがログインできる)
8. 誰でもログインできるようにする時は、チャネルを「Published」にする(画面のボタンだけ、審査の記載なし。開発中には戻せない)

- 任意: LINE の通知(用途 notify)・webhook を使う時は、公式アカウントを作って Messaging API を同じプロバイダーで有効にし、Messaging API チャネルの値を `LINE_MESSAGING_CHANNEL_ACCESS_TOKEN` / `LINE_MESSAGING_CHANNEL_SECRET` に入れ、Webhook URL に `https://<your-domain>/api/webhook/line` を登録する(`LINE_MESSAGING_CHANNEL_SECRET` と `LINE_PROVIDER_ID` がそろわないと受け口は 404)。友だち追加の `bot_prompt` には LINE Login チャネルに公式アカウントをリンクする設定も要る(`src/lib/line/README.md`)
- どれもブラウザで行う(API・CLI は無い)

## 人にしかできない場面

- login: LINE ビジネス ID の作成と LINE Developers Console へのログイン
- identity: 開発者の登録・メールの権限の申請のスクショ
- consent: チャネル作成の LINE Developers Agreement と、メールの権限の申請の同意 2 つ
- チャネルの公開(Published への切り替え、戻せない)の判断

## 確かめ方

- ログインの画面に LINE のボタンが出るか(出ない = 3 つの値のどれかが空)
- `/api/auth/connections/line/start?use=login` を開いて LINE の同意の画面に進むか(404 = 値がそろっていない)
- 開発中のチャネルで、Admin か Tester のアカウントで同意 → `/signup/register`(LINE のメールと名前が入っている)→ 規約に同意 → 送信 → `/signup/complete` まで進むか(審査なしで通った、2026-12-04 実地)

## 落とし穴

- メールの権限が無いと `email` が返らず、LINE での新規登録は進まない(`email_required`)。LINE は `email_verified` を出さないので、メールは確かめ済みとして扱われない
- 同じメールの利用者が論理削除のまま DB に残っていると、新規登録が `email_unavailable` で止まる。開発の DB なら `pnpm task user:hard-delete` で消す(退会していない利用者は hard-delete も状態の一括変更も断るので、先に本人が /mypage/withdraw で退会する)。その時の外部の後始末(outbox)は道具からは押せず警告が出るだけなので、ローカルでは `pnpm task outbox-dispatch` で流す(本番は毎分の定期処理が流す)
- `LINE_PROVIDER_ID` を入れ忘れると、チャネルの値がそろっていてもボタンが出ない
- プロバイダーを後から替えると利用者の ID が変わり、前につないだ人と結ばれない。最初に「どの単位で分けるか」を決める
- 開発中のチャネルは Admin / Tester 以外ログインできない。Published にすると開発中には戻せない
- コールバックの URL が `APP_BASE_URL` から作る値と違うと LINE の画面で断られる
- 開始から戻りまでの流れの cookie は 10 分で切れる。LINE の同意やログインを人に渡して 10 分を過ぎると戻りで `invalid_state` になる: 人の準備ができてから開始の住所を開く
- 再ログインは LINE 側のセッションが残っていれば「Log in」のボタン 1 つで戻る(資格の入力なし)
