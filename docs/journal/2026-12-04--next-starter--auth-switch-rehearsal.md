# 2026-12-04 認証の切り替え(auth:switch)の予行 — next-starter 自身の DB

> owner: next-starter

計画書 02 の 02-9(order 38)。next-starter の DB(開発と本番で同じ DATABASE_URL、project.md ENVIRONMENT)で、切り替えの命令を通しで流し、動く画面で試しの一覧を回した。フォークの写し(S11)の前の上流の予行(D93)。

## 前の状態

- `pnpm db:push:check`: 差分なし(push は要らなかった)
- users 25: local の管理者 5(パスワードあり)、email 有効 3 / 退会 9、google.com 退会 1、custom 7(デモ 6 有効・メール無し、1 退会)。LINE / X の連携 0、身元の表 0、task_runs の auth:* 0
- `pnpm task auth:identity-check`(1 回目): emailCollisions 2 組(adminGeneral 1)、missing* は埋め戻しの前なので全員分

## データの直し(D95 と Architect の答え Q1)

正規化したメールの重なり 2 組(退会者の行も数える、D73)。`pnpm ops db inspect query` の UPDATE 1 文で 4 行のメールを替えた(01:43 JST)。管理者は身元が無くログインできず、資格の操作は 503 で止まるので、アプリの画面からは直せなかった。生の SQL なので監査とリクエストの記憶は通っていない(この記録が代わり)。

| users.id | 役 / 状態 / 種類 | 前のメール | 後のメール | 理由 |
| --- | --- | --- | --- | --- |
| 05435d28-29e6-40cd-9c14-8966da7ea6dc | admin / active / local | yokouchi@wildweb.tokyo | yokouchi+admin@wildweb.tokyo | D95: 管理者 × 一般の組は管理者の側が替える |
| 019b438a-18eb-737d-b2df-8229acc3b6ec | user / withdrawn / email | yokouchi@wildweb.tokyo | yokouchi+withdrawn-019b438a@wildweb.tokyo | 退会済みの重複は +withdrawn-<id8>(Q1 b) |
| 019b4394-a4ae-7b83-971e-1fab175b992b | user / withdrawn / google.com | yokouchi@wildweb.tokyo | yokouchi+withdrawn-019b4394@wildweb.tokyo | 同上(後で物理削除、下) |
| 019ba13a-7dd0-7407-813a-37a899ec3fd0 | user / withdrawn / email | yokouchi.cias@gmail.com | yokouchi.cias+withdrawn-019ba13a@gmail.com | 同上(新しい方 019bfecf がアドレスを持つ) |

- yokouchi@wildweb.tokyo は debugger 019c118c(有効)が持ち続ける
- 直した後の auth:identity-check: emailCollisions 0・adminGeneralPairs 0

## 切り替えの命令の実行

打った形: `pnpm task auth:switch -- --backup-to=<スクラッチ>/auth-switch-20261204*.dump --app-url=http://localhost:3002`(この作業場所の開発サーバー、`/api/health` の guards.authSwitch = 1)

| 回 | 時刻(JST) | 結果 | 段の記録 |
| --- | --- | --- | --- |
| 1 | 01:44 | failed(start で止めた、何も書いていない) | start ok → バックアップの check: `pg_dump` が動かない(この機械に入っているのは postgresql-client-common の振り分けだけ、sudo なし) |
| 2 | 01:45-01:51 | failed(check で止めた、段は戻した) | start → raise(strict、visibleAfterMs 10000)→ drain 310 秒 → backup(pg_dump、10 表、28,820 B)→ backfill(users 25 読み、身元 16 人分・許可 16・パスワード 5、demo 6 / custom 1 を飛ばす、googleMissing 1)→ check ok:false → lower restored |
| 3 | 01:53-01:59 | **succeeded**(runId a143a570-fa90-48c9-ba8f-82a799377110) | start → raise → drain 310 秒 → backup(31,552 B)→ backfill(users 24、身元 17 人分・許可 1 足す・パスワード 5 を書き直し、googleMissing 0)→ check ok → pending 0 件 → lower restored |

- `pg_dump`: 公式の apt の pool から `postgresql-client-17_17.12-1.pgdg22.04+1` と `libpq5_18.7-1.pgdg22.04+2` を落とし、`dpkg -x` でスクラッチに広げて PATH の前に置いた(入れていない)。サーバーは PostgreSQL 17.12(Neon)。フォークの機械にも同じ主版のクライアントが要る(手引き Internals.md に 1 行)
- 2 回目の check の止まり: `heldByOther` 1 = 退会者 019b4394(google.com)と退会者 019b438a(email)が同じ Firebase uid `tU3vA0up…` を provider_uid に持つ(旧 separate の頃に 1 つの Firebase のアカウントへ 2 行)。身元は先の 019b438a が取った。019b4394 は missingIdentity と missingGoogle にも出た(その uid に google の rawId が無い)
  - Architect の答え: 019b4394 を `userService.hardDelete`。入口が無かった(`pnpm ops data delete` は user で閉じている)ので `pnpm task user:hard-delete`(退会者だけ、dry-run あり)を足して消した(01:53、runId 59cbf882-…、監査 user.hard_deleted)。消した側は身元を持たないので、提供元のアカウントの削除は積まれていない(outbox_jobs 0 行を確かめた)
- 終わりの状態: task_runs の auth:switch = failed 2 件・succeeded 1 件。`/api/health` の maintenance.active false(段は前の値の normal に戻った)。切り替えの後の auth:identity-check は全部 0(missingLoginGrant を含む)。auth_identities 19・auth_use_grants 19・auth_password_credentials 5(試しで足した 2 人を含む)
- バックアップの写しは記録の後に消した(利用者の行を含むため)

## 試しの一覧(動く画面、開発サーバー http://localhost:3002、Playwright)

メールはこの環境では 1 通も出ない: Resend が送り元のドメイン(example.com、未確かめ)を 403 で断る(message_deliveries の過去の行も全部 http_403)。リンクを出す口は送れないと行を消して 500 を返すので、リンクの行は `pnpm workflow devcheck run db-write` で既知の値のハッシュ(sha256)で入れ、`/auth/continue?t=…&k=…` を開いた(Architect の答え Q2 の延長: 送ったリンクの行の書き換えでなく、行を入れた)。`+` のつくアドレスは使い捨て扱いで送らずに sent を返す決まり(spamGuard)なので、新しいアドレスは `j89-*@example.com`。

| 試し | 結果 | 中身 |
| --- | --- | --- |
| 自前の管理者のログイン | 通る | agent-admin@example.test(既存の local の管理者、写した身元とパスワードの資格)→ /admin |
| メールの利用者のログイン(新しい人) | 通る | j89-signup@example.com を /login → Firebase のログイン → セッション |
| 既存のメールの利用者(写した身元)| 通る | envoy05(yokouchi+envoy05@wildweb.tokyo)を再設定 → そのままログイン(セッション userId 01a1a3c1…)。パスワードは J89 の試しの値に変わった |
| 新規登録 /signup | 通る(直しの後) | リンク → 続ける → 本登録 → 利用者・身元・login の許可・セッション。ようこそが「不正なアクセス」になる不具合を直した(下) |
| 新規登録 /entry | 通る | 同じ流れ、ようこそ表示まで。1 回目は reCAPTCHA v2 の画像の問題が出たので取り消し、出し直しで v3 が通った(画像の問題は解かない) |
| 退会者の戻り | 通る | /entry の人を /mypage/withdraw で退会 → 同じアドレスの登録 → 『以前のアカウントで再開します』→ 同じ users.id で active、監査 user.rejoined。途中で IP ごとの登録の回数(signupRegister ::1)に当たったので rate_limits の 2 行を消した |
| 再設定 | 通る | envoy05(上)。リンク → 新しいパスワード → そのままログイン |
| メールの変更 | 通る | j89-signup → j89-changed@example.com(リンク → 続ける →「変更しました」)→ 新しいアドレスで Firebase のログイン |
| メールの無い利用者 | 通る | デモの利用者 3a8b96d4…(custom・身元なし)で POST /api/demo-login → セッション isDemo |
| 503 の守りが開いた | 通る | 成功の記録の後、本登録の送信(submitSignup)・ログインが 503 にならない |
| メールが届くこと | ここでは試せない | Resend の送り元のドメインが未確かめ(403)。フォークの写しで |
| 既存の LINE / X / Google の利用者のログイン | ここでは試せない | 行が 0(google.com の退会者 1 は重複として消した)。S11 の写しで |
| LINE の通知 | ここでは試せない | LINE の通知の許可の行 0。S11 の写しで |

## 見つけて直した不具合(この指令のコミット)

- `bae96ab0e` task: `pnpm task` が env を静的 import の後に読んでいたため、`@/lib/cron` → `@/lib/drizzle` が空の DATABASE_URL で db を決め、DB を読むタスクが「DATABASE_URL が未設定」で止まった → env を読む `./env.ts` を最初の import に
- `7a03da673` auth / user: 確かめの heldByOther の一覧に reason(same_provider_uid_row / identity_of_other_user)と両方の状態、退会済みの重複を消す `user:hard-delete`、手引きに 2 行(重複の扱い・pg_dump の無い機械)
- `cc8f68fc5` auth: 埋め戻しで同じ (issuer, subject) を 2 行が求めた時、身元を取った方の login の許可(local ならパスワードの資格も)が漏れていた(持ち主の表を後の行で上書き)→ 持ち主の利用者ごとに引く。確かめに missingLoginGrant を足した(2 回目で 019b438a の許可が漏れ、3 回目の打ち直しが偶然足していた)
- `3376578bb` auth: 本登録の送信の後のようこそが毎回「不正なアクセス: 遷移トークンがありません」(読み直しに替えた時にトークンを置く所が無くなっていた)→ 移る前に置く
- `83b739915` auth: 受信箱の API が 500(Cannot access 'channels' before initialization)。messaging の一覧 → LINE の送信チャンネル → auth の connections の索引 → … → messaging の輪 → 読み口だけの入口 `services/server/connectionReads` を分け、呼び手(messaging の LINE、userXProfile)をそこへ(Architect の答え B)

## 残した行(画面と命令で作った物)

- users: j89-signup(今は j89-changed@example.com、fdea2ea7-f63a-4b40-9e8b-1f17c1ad0715)・j89-entry(be538dcd-9bfa-4e24-97dc-60592b44e71f、退会 → 戻り)とその身元・許可、Firebase のアカウント 2 つ
- envoy05 のパスワード(Firebase)が試しの値に変わった
- users 019b4394 は物理削除、4 行のメールの書き換え(上の表)
- rate_limits の ::1 の signupRegister / signupSubnet の行は消した。devcheck で入れたリンクの行 5 は片付けで消した
