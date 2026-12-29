# auth — Internals

## Overview

auth の README の Internals を分けた文書。セッション・クレーム・セッションを出す口・資格の操作の照合・身元と用途の表・宣伝の同意・ページの認可・置き場所の検査・クライアントのセッションの仕組み。

## Internals

### セッション

- JWT のみのセッション。セッションテーブルは持たない。Cookie 名は `__session`(`src/lib/jwt/config.ts` の `cookieName`、上書き `src/config/lib/jwt.config.ts`。もともと Firebase Hosting が転送する唯一の Cookie 名に合わせた物)。`SameSite=Lax` / `HttpOnly` / `Secure` / `path=/`(`constants/session.ts`)
- 有効期限は既定 7 日(`lib/jwt` の設定)、デモユーザー 10 分(`demo` の設定の `session.maxAgeSeconds`、デモのログインの機能が開のとき)。`GET /api/auth/session` で再発行するローリングセッション。再発行も `resolveSessionUser`(DB 照合・強制失効チェック)を通し、新トークンは DB の現在値と旧トークンの運ぶ値(`getSessionCarried`)から `refreshSession` で署名する(変わるのは発行時刻と期限だけ)(失効済み / ユーザー不在 → 401 + Cookie 削除)
- `resolveSessionUser`(`services/server/session/token.ts`)が JWT 検証後に DB から現在値を引いて `SessionUser` を組み立てる。管理画面でのステータス・ロール変更は次のリクエストで反映される。DB 障害時は null(安全側)
- 強制失効: `invalidateSessionsForUser`(`services/server/sessionInvalidation.ts`)が user の `userService.invalidateSessionBoundary` で `users.sessions_invalidated_at` を更新し(users を書くのは user のサービスだけ)、それより前に発行された JWT(`iat < sessions_invalidated_at`)を `resolveSessionUser` が拒否する
  - 提供元の ID トークンをセッションに替えるとき(`createFirebaseSession`・`register`)も、口の照合の結果の `authTime`(その提供元のセッションの認証時刻)が境目より前なら 401(Firebase の取り消しが失敗していても止まる)。比較は `services/server/session/invalidationBoundary.ts`
  - 境界時刻・監査ログ `auth.session.invalidated`・提供元の側のログインの失効(送り箱 `auth.revokeSessions`。Firebase = リフレッシュトークンの revoke)を 1 つの TX で書く。取引の中で提供元を呼ばず、積んだ行はコミットの後に押す(保証は定期処理 outbox-dispatch)。提供元がアカウントを持たない行(`local`・`custom`)は積まない
  - 発火元: パスワード変更(`setAccountPassword` → `invalidateSessionsForUser`、`withOutbox` の TX)と `banned` / `security_locked` への遷移(管理の変更・一括変更・ログインロックアウト。auth の userLifecycle の項目 `plugs/userLifecycle/sessionInvalidation.ts` が遷移の TX の中で同じ 3 つを書く)
- `getTokenOnlySession` は JWT クレームのみ(DB を引かない stale な値)。監査ログの actor 抽出やデモ判定など
- 印(セッションの Cookie)がある時は、`getSessionUser`・`getTokenOnlySession` が確かめの前に `connection()`(next/server)を待つ = request の時だけ確かめる(JWT の期限は今の時刻、利用者は DB の現在値 = request のデータ)。`partialPrefetching` のセッションごとの殻の事前の描画ではそこで止まり、セッションの部分は穴になる(時刻を読むと Cache Components が事前の描画を落とす)。印の無い描画(未ログイン)は止めない = 公開のページの殻は変わらない。root の `AuthSessionProvider` も `getSessionUser` で読む(守り・loader と 1 回の引きを共有)
- JWT の署名・検証・Cookie 抽出の汎用部分は [lib/jwt](../../../lib/jwt/README.md)
- `local` の管理者ログインは Firebase なしで完了する: Firebase のサーバー側が未設定(`isFirebaseServerConfigured()` が false)ならカスタムトークンを作らず `firebaseCustomToken: null` を返し、`useAdminLogin` は null かクライアントの Firebase が未設定なら Firebase Auth に触れない。設定済みなら今まで通りカスタムトークンでサインインする(Storage のルール・chatRoom・`useFirebaseAuthSync` 用)。設定済みで失敗したときはログインも失敗する

### セッションのクレーム

トークンは 2 つの値を持つ(型は `entities/session.ts`):

- DB の値 `SessionDbValues`(userId・role・status・isDemo・name): リクエストごとに DB から読む。クレームの role 等は信用しない。`SessionUser` はこれと同じ(身元はクレーム idn と運ぶ値、D105)
- 運ぶ値 `SessionCarried`(発行の時に分かった事実、切り替えの版から必須 D105。読むのは `getSessionCarried()`、`services/server/session/getSessionUser.ts`):
  - `auth_time` = 認証した時刻(秒)→ `authTime`
  - `amr` = 手段の短い名前の配列 → `methods`。語彙は lib/authBackend の `AUTH_METHODS`: `pwd`(パスワード)・`link`(メールのリンク)・`sms`(電話の確認コード)・`oauth`(外部の提供元)・`token`(発行済みのトークン)
  - `idn` = `{ iss, sub }` → `identity { issuer, subject }` = 身元の一意の鍵(D4)。iss は検証したトークンの iss をそのまま(Firebase = `https://securetoken.google.com/<projectId>`)、自前 = 予約の `"local"`(`LOCAL_AUTH_ISSUER`)、iss の無い手段 = 項目が宣言した固定の文字列。`firebase:` / `line:` のような短い名前は作らない
- 発行する道ごとの値: Firebase のログイン・本登録 = 照合した ID トークンの時刻(無ければ照合した今)・手段(sign_in_provider から、分からなければ空)・身元(`carriedOfVerifiedCredential`)| 自前のログイン = 今・`pwd`・`local` + 自前の身元の subject | デモ = 今・`token`・身元なし(`systemTrustCarried`、身元の証しが無い)
- 必須(D105): `auth_time` と `amr` はどのトークンにも、`idn` はデモ(`isDemo`)以外のトークンに要る。無いトークン(K1 より前に出した物)は検証で落ちて利用者なし = 1 回ログインし直す(notice とメンテの告知に書く)。旧 2 クレームは読まない。ローリングの再発行(`refreshSession(cookies, { user, carried })`)・復帰の後の出し直し(`refreshSessionForUser(cookies, user)`、route は行を渡すだけ)は旧トークンの運ぶ値をそのまま写す(検証できるセッションが無ければ 401、時刻・手段を作らない)

### セッションを出す口

- 受けるのは `BoundIdentity` だけ(作り手 2 つの外の物は 500。失効の境目の比べを飛ばした利用者ではセッションを出せない)
- 順番: ① 状態の分岐 `assertSessionStatus`(`security_locked` / `pending` / `withdrawn` は 403、`inactive` は `requiresReactivation: true`、`suspended` / `banned` はセッションを出して画面が `/restricted` へ)→ ② `userService.updateLastAuthenticated`(最終ログイン・`metadata.loginHistory`・`user_login_events`・ロックアウトの数の解除)→ ③ `issueSessionToken(user, carried, options?)`(`SessionUser` を組み立てて、運ぶ値のクレームと一緒に署名。既定の maxAge は `isDemo` でデモの短い時間 / 通常)→ ④ `issueSessionCookie`
- 拒否(403)なら何も書かない(最終ログインも Cookie も)。Cookie は分岐を通った後でしか出ないので迂回できない
- 退会者(`withdrawn`)は 403 `account_unavailable`(`AccountUnavailableError`、文言 `authConfig.login.texts.accountUnavailable`、D124)。戻るのは登録の券 → 本登録フォームの道だけ(パスワードのログイン・外部の提供元の入口 login も同じ断り、券は開かない)
- 上流のログイン(`firebaseSession`・`localLogin`)と本登録の送信(`signup/submit.ts`、`establishSession`)は `bindVerifiedIdentity` で結んだ身元から、デモ(`demoLogin`)は `trustSystemIdentity` から、`issueBoundSessionToken(identity, { maxAge? })`(route が Cookie を書く形のため、route と service の戻り値は変えていない)。署名の部品 `issueSessionToken` を呼ぶのは `establishSession.ts` と出し直しの `refreshSession` だけ。ローカルログインの状態の分岐は失敗の記録とロックアウトを伴う別の物
- メール / OAuth のログイン(`createFirebaseSession`)も最終ログインの更新は `updateLastAuthenticated`(`user_login_events` に行が残り、成功でパスワードのロックアウトの数が消える)

### 資格の操作の照合

- 自前(local)の実装は意図を積まない: 作る時は ② で何も書かず(id とハッシュだけ)、③ の取引が自前の身元・login の許可・パスワードの資格を書く。② と ③ の間で止まっても何も残らないので照合の相手は無い

- ②と③の間で止まった意図(`pending` のまま 15 分)は cron `auth-intent-reconcile`(15 分ごと、締切つきの束 `runBudgetedBatches`)が提供元と DB を見比べて閉じる。DB が正(`services/server/credentials/reconcile.ts`)
- `create_account`: その id を持つ users の行が在れば `done`、無ければ提供元のアカウントを消して `compensated`(id を足す前に止まった意図は目標のメールで提供元を引く)
- `set_login_email` / `set_login_phone`: 提供元をその利用者の DB の値にして `done`(行が無ければ `failed`)| `set_password`: DB に見比べる値が無いので `failed`
- 1 件の失敗は記録して次へ(その意図は `pending` のまま次の回に拾う)
- 閉じた意図は作ってから 30 日で増設点 expiryRules の項目 `plugs/expiryRules/authIntentsPrune.ts`(`pii: true`、cron `expiry-prune`)が消す

### 身元と用途の表(02-4 で置き、02-5 からログインの道が読み書きする)

列・鍵は各登録の `entities/<登録名>/drizzle.ts` の頭の説明。どれも uuid の主キー(提供元の情報だけ (identity_id, item) の複合)と timestamptz:

- `auth_identities`(authIdentity): 利用者 × 身元 (issuer, subject)。一意 (issuer, subject)、利用者に 0..n。メール・表示名は持たない
- `auth_password_credentials`(authPasswordCredential): 身元 "local" 1 つに 1 行のハッシュ(`hash_method` scrypt | firebase-scrypt)と一時のロックの 3 列(02-6 から自前のログインが読み書きする)
- `auth_use_grants`(authUseGrant): 身元 × 用途(login・notify・API …)の許可。一意 (identity_id, use)
- `auth_provider_keys`(authProviderKey): 身元 × 鍵の枠のトークン。値は `@/lib/crypto` の暗号だけを通す。一意 (identity_id, slot)
- `auth_provider_infos`(authProviderInfo): 身元 × 項目の名前の値(jsonb)。メール・画像は入れない
- `auth_registration_tickets`(authRegistrationTicket): 登録の券(値はハッシュだけ、users への FK なし)。期限切れは expiryRules の項目 `registrationTicketsPrune`(`pii: true`)が消す
- `auth_verification_links`(authVerificationLink): 確かめのリンク(signup | reset | email_change、値はハッシュだけ、1 回だけ)。期限切れは使った行も expiryRules の項目 `verificationLinksPrune`(`pii: true`)が消す
- 埋め戻しと確認(`services/server/identity/backfill/`、02-4 の骨):
  - 埋め戻し: users → 身元 + 用途 login(local のハッシュとロックの 3 列 → パスワードの資格、scrypt)。Firebase の google.com の利用者は口 auth の `getAccount` の `linkedProviders`(providerData の rawId)で Google の身元(`https://accounts.google.com`)+ login も(D102。Firebase の身元とその login も残す)。`user_line_profiles` → LINE の身元 + notify + 情報 name、`user_x_profiles` → X の身元(`https://x.com`)+ api(scope)+ 鍵の枠 oauth2(暗号のまま)+ 情報 name・preferred_username
  - 身元を作らない行: デモ(`is_demo`・custom)・シミュレーター(provider_uid `simulator:…`)・新しい流れ(本登録フォーム)で作った行(`new_flow`: 古い列は google.com・twitter.com・oidc でも身元は提供元本来の (issuer, provider_uid) で先に在る = その利用者の subject = provider_uid の身元に写すはずの発行元が無い行。Firebase の iss の身元を付けない)
  - 何度流しても同じ: 身元・login / notify の許可は在れば何もしない。パスワードの資格(ハッシュ・ロックの 3 列)・X の鍵(暗号のまま、値が変わった時だけ使えない印を外す)と api の scope・情報の値は古い表の値に書き直す(数は `refreshed`)。締切つきの束で、止まれば incomplete(同じ命令で続きから)。表の無い閉じたドメインの段は飛ばす
  - 確認(読むだけ): 身元の漏れ・パスワードの資格の漏れ・写した身元の login の許可の漏れ・Google / LINE / X の漏れ・同じ身元を別の利用者が持つ行(新しい流れの行は見ない)・正規化したメールのぶつかり(`normalizeEmail` そのもので数える: users を束で読み `backfill/emailCollisions.ts`。大文字小文字だけの違いも 1 組、管理者 × 一般の組の数、D91 (a) D95)・切り替えの表のトリガー。1 件でもあれば一覧を出して止める
  - 移行 `auth:identity-backfill`・`auth:identity-check`(notice `20261203-151500-tables-backfill`)。メンテの厳しい段では書けない(`pnpm task` が本体を凍結の範囲で走らせる)
- 切り替えの命令 `pnpm task auth:switch`: 下の「切り替えの命令」
- 動いている間の読み書きはただ 1 か所 `services/server/connections/store.ts`(身元を結ぶ・別の利用者の身元は 409・許可・鍵(暗号)・情報の入れ物(届いた項目だけ、項目ごとの写した時刻)・鍵の取り消しの印)
- 埋め戻しの LINE の身元の発行元は LINE の項目と同じ `lineIssuer()`(提供者の範囲つき、env `LINE_PROVIDER_ID`。無ければ LINE の段は止まり、users の line の行は作れない行に数える)
- 読み手の切り替えは 02-9、メールを 1 メール 1 アカウントの部分一意(`users_email_uq`)にしたのは 02-10。users の古い列(`provider_type`・`provider_uid`・`local_password`・ロックの列)と表 `user_line_profiles` / `user_x_profiles` は 02-9 の形のまま宣言だけ残し(D121、切り替えが読む)、消すのは計画書 03

### 切り替えを待つ守り(D103)

`services/server/identity/switchGate.ts`: 切り替えの命令の成功の記録(`task_runs` の `auth:switch` succeeded、止める鍵 `auth-switch`)が無く、身元を持つはずで身元の行の無い利用者(確認の `missingIdentity` と同じ決まり)が在る間は、503(code `auth_switch_pending`、メンテと同じ形)で何も書かない。新しいプロジェクト(そういう行なし)・DB 未設定は待たない。

- 入口: `bindVerifiedIdentity`(すべてのログイン・本登録の結び)・資格の操作(`credentialOps` の作る・パスワード・メール・電話。閉じる settle・compensate は通す)・本登録の送信(`submitSignup`)・つなぐ(`addConnectionUses`、claim-ticket も)
- 外部の提供元の流れの戻り(GET)は `?login_error=auth_switch_pending` / `?connection_error=auth_switch_pending`
- 済んだと分かったら process の間は読まない。待ちの間は呼ばれるたびに読み直す(命令の後は配備し直さずに通る)
- 起動時の一覧: 点 startupTasks の auth の項目 `authSwitchPending` が待ちの間だけ 1 行『認証の切り替え待ち』を出す
- 守り・目印(`switchGuard.ts`)・起動の項目は最後の計画書の区切りで消す

### 切り替えの命令(auth:switch、D61 (2) D19 D91 (e) D103)

今の users・LINE / X の連携の表から身元の表へ 1 回で切り替える運用の命令(`services/server/identity/switchCommand.ts`、タスク `scripts/tasks/switch.ts`)。厳しい段でも書いてよいただ 1 つのタスク(全体を `allowFrozenWrites("switch-command")` の中で流す)。段ごとに 1 行の記録 `{"scope":"auth-switch","step":…}` を出す。

メンテの道はただ 1 つ(D121): 先端を取り込む → 配備 → 足すだけの `db:push` 1 回 → `auth:switch` → 試しの一覧。先端は 02-9 の形の古い列・表と切り替えの道具を持つので、切り替えの前の DB(01 の前の形)へ先端から流す `db:push` は足すだけになる(身元の表・`users_email_uq` など。古い列・表は消さない、消すのは計画書 03)。

前にすること(この順。確かめと直しの道具は身元の表を読むので push の後):

1. 先端(守り = 成功の記録が無い間の 503、D103 の入った版)を全部の配備先に出す。その版は `/api/health` の `guards.authSwitch` に守りの番号(`identity/switchGuard.ts` の `AUTH_SWITCH_GUARD`)を出す
2. push の前: 保存した値がそのまま同じメールの行(大文字小文字も同じ)があると `users_email_uq` の作成で push が止まる。この時だけ片方のメールを書き換えて 0 にする(退会済みは `<local>+withdrawn-<id8>@<domain>`。ただし `+` 付きの gmail は spamGuard が使い捨てと見る)。大文字小文字だけ違う 2 行は push を止めない(切り替えの段 8 が正規化する前に、次の確かめの `emailCollisions` で直す)
3. `pnpm db:push` を 1 回(足すだけ)・`pnpm db:push:check` 0
4. `pnpm task auth:identity-check` でぶつかりを見て直す(push の前の DB では身元の表が無く `Failed query` で落ちる)。管理者 × 一般の同じメールの組は管理者の側のメールを替える(D95)
5. 同じ外部アカウントを 2 行が指す組(確認の `heldByOther`、一覧の `reason` が `same_provider_uid_row` = 旧 separate の頃の重複): 退会済みの重複は `pnpm task user:hard-delete -- --users <id> --reason "<理由>"`(`--dry-run` で先に見る)、生きている重複は人が決める。消す側が身元を持っていても(止まった切り替えの埋め戻しが作った時)、もう一方の行が同じアカウントを指す間は提供元のアカウントの削除を積まない(`providerAccountForCall`、監査 `auth.provider_account.call_skipped` に両方の id)
6. `pg_dump` の無い機械では入れる(サーバーと同じ主版。sudo が無ければ公式の apt の pool の `postgresql-client-<版>` と `libpq5` を `dpkg -x` で手元に広げて `PATH` に置く)か、差し替えで Neon のブランチなどにする
7. バックアップの行き先を決める。上流の既定は `pg_dump`(PostgreSQL のクライアント、サーバー以上の版)で切り替えの表だけを写す。仮の行の利用者が他の表に行を持つ時は、DB 全体の写しを別に取るか差し替え(Neon のブランチなど、`src/lib/task/README.md`)を使う

打つ: `pnpm task auth:switch -- --backup-to=<パス> [--app-url=<URL> …] [--budget-minutes=<分>]`(`--app-url` の省略 = `getAppBaseUrl()`、締切の省略 = 360 分)

試し走り: `pnpm task auth:switch -- --dry-run` = 消す仮の行の数と、下の「仮の行を消させない外部キー」の一覧を出すだけ(何も書かない。守り・段・待ち・バックアップ・埋め戻し・削除なし。ランナーは dry-run と記録して鍵を取らないので成功の記録にならない)。本番の前にこれで 0 件を確かめる

段:

1. start: 配備先ごとの守りの番号・メンテの設定を書けるか(コードで持つキーでない)・バックアップの段の `check`。欠ければ何も書かずに止める(記録 failed、`TaskNotStartedError`)。続けて仮の行を消させない外部キー(下)を読む。1 件でもあれば段を上げずに止める
2. raise: メンテを期間なしの厳しい段にする(前の値を覚える。`settingService.raiseStrictMaintenance`)
3. drain: `authConfig.switch.drainSeconds`(配備先の要求の時間の上限、既定 300)+ 設定の読みのメモの期限だけ待つ
4. backup: `taskBackup.run`(結果の行き先は実行の結果に残る)
5. backfill: 上の埋め戻し
6. check: 上の確認
7. pending: 直前にもう一度、仮の行を消させない外部キー(下、厳しい段の下で確定)。1 件でもあれば何も消さずに止める。無ければ仮の行(users.status pending、D91 (e))を `userService.hardDelete` で消す(節目 hardDeleting・監査)
8. emails: 保存済みの `users.email` を `normalizeEmail` の形に書き直す(`userService.normalizeStoredEmails`、形の違う行だけ、1 人 1 つの節目の TX で attributesChanged(email))。結果の `emails`(`scanned`・`normalized`)。6 の `emailCollisions` 0 の後なので一意にぶつからない(D93「小文字にそろえた後に部分一意」)
9. 成功: 実行の記録 `task_runs` の `auth:switch` succeeded と結果の数 = 成功の記録(D103 の守りが読む)
10. lower: 2 で覚えた値に戻す(どの終わり方でも。`settingService.restoreMaintenance`、メンテを解く書き込み)

終わり方と次の手:

| 終わり方 | 記録 / 終了コード | 意味 | 次の手 |
| --- | --- | --- | --- |
| start で止めた | failed / 1 | 何も書いていない、段も上げていない | 文の理由(守りの無い版・行き先・`pg_dump`)を直して打ち直す |
| start で外部キーに止められた | failed / 1 | 何も書いていない、段も上げていない。文に表.列と利用者 id | 下の直し方の後に打ち直す |
| pending の直前で外部キーに止められた | failed(結果に一覧)/ 1 | 写した後、仮の行は 1 件も消していない、段は戻した、成功の記録なし(守りの 503 のまま) | 下の直し方の後、新しい行き先で打ち直す |
| check で止めた | failed(結果に一覧)/ 1 | 新しい表に写しただけ(古い版がそのまま動く)、仮の行は消していない、段は戻した | 一覧の行を直し、新しい行き先で打ち直す |
| incomplete | incomplete / 2 | 締切で止めた、段は戻した | 同じ命令(新しい行き先)で始めから。写しは打ち直せる |
| 途中の誤り | unknown / 1 | どこまで書いたか分からない、段は戻した(戻せなければ文に「厳しい段のまま」) | 確かめて `pnpm task --resolve <runId> failed` の後に打ち直す |

仮の行を消させない外部キー(D153、`services/server/identity/pendingBlockers.ts`): pg のカタログ(`pg_constraint` contype 'f'、参照先 `users.id`、`confdeltype` 'r' = RESTRICT・'a' = NO ACTION、`pg_attribute` で参照する列。スキーマを問わない = fork の表も)を読み、その外部キーごとに仮の利用者を指す行を探す。1 件でもあれば何も消さない(上流は fork の表の行を消さない)。文と結果に `<スキーマ>.<表>.<列>`・外部キーごとの利用者 id(20 人まで + 数)・止められた利用者の数。CASCADE・SET NULL・SET DEFAULT は今まで通り(消す側で片付く)

- 直し方: その外部キーを `ON DELETE CASCADE` にする、または自分でその行を消す(使い捨てのタスク、またはその利用者の `pnpm task user:hard-delete -- --users <id> …`)。その後に打ち直す(先に `--dry-run` で 0 件を見る)
- 節目 hardDeleting の項目が片付ける表でも止める: この守りは消す前にカタログだけを読み、項目の中身を知らない(項目は `userService.hardDelete` の TX の中で users の削除の直前に走る)。その項目で片付けたいなら `user:hard-delete` でその利用者を先に消す

結果が分からない(unknown)まま終わった実行は止める鍵を握ったまま残り、同じ鍵の次の実行を断る(「同じ止める鍵の実行が成功済み・結果不明・実行中です」): `auth:switch` の途中の誤りも、`auth:identity-check` の誤り(push の前の DB で流した `Failed query` など、鍵 `migration:20261203-151500-tables-backfill:auth:identity-check`)も同じ。確かめてから `pnpm task --resolve <runId> failed` で閉じ、打ち直す
| 成功 | succeeded / 0 | 写し・確認 0 件・仮の行の削除・メールの正規化まで済んだ | 下の後にすること |

段が戻らなかった時(文に「厳しい段のまま」・命令が段を戻す前に落ちた): `pnpm task setting:maintenance-unlock` で段を下ろしてメンテも切る(メンテを続けるなら `-- --keep-maintenance`)。下ろすまで管理画面の保存も 503。

止める鍵 `auth-switch`: 成功した切り替えは二度と流さない(成功の後は古い表が元でない。打ち直すと新しい流れの鍵を古い値で書き直す)。成功の後の確かめ直しは `auth:identity-check`。

後にすること(D19): `auth:identity-check` をもう一度 → 試しの一覧(入口ごとの新規登録・既存のメール / LINE / X / Google の利用者と管理者のログイン・退会者の戻り・再設定・メールの変更・LINE の通知・メールの無い人)。戻し方: 成功の前は前の版(先端の前の main)を出し直す(DB は表と列を足しただけで、前の版はそれを読まない)、成功の後はバックアップ(`pg_restore`)+ 前の版。古い列・表が残っても先端の版は読み書きしない(読むのは切り替えと守りだけ)。

### 宣伝の同意

- 本登録フォームの宣伝の同意は受け口 `signupConsents` の messaging の項目 `marketingConsent`(Extension)。門 `messagingPromotionEmail` が開いている間だけ(項目の `isActive()`)上流のフォームがチェックを 1 つ出し(文 = 項目の `label`、既定は外れ・規約とは別)、`consents.marketingConsent` を送る。記録は messaging の宣伝のメールの同意(履歴のラベル = 設定の文、D110 D234)
- 退会者の戻りは前の同意を引き継がず新しく聞く(D63 (3))

### メール + パスワードの入切(D141 D142)

- 判断は `services/server/emailPassword.ts` の 1 か所: `emailPasswordOpenFor(role)` = 区分 admin か、スイッチ `authConfig.userEmailPassword` が入 / `ownPasswordOpenFor(role)` = 区分 admin か、口 auth が local でスイッチが入 / `emailSignupOpen()` = スイッチだけ(新規登録は一般の利用者を作る)
- パスワードの置き場は選んだ口 auth の実装(`authBackendStatus.selected`): local = 全ての区分が自前の資格(`POST /api/auth/local/login`)、firebase = 管理者だけ自前、一般の利用者は Firebase のパスワード(`POST /api/auth/firebase/login` の手段 pwd)
- 切の時に断る所: 自前のログイン(今までの 403、監査の理由 `not_admin_role`)・Firebase のログインの手段 pwd(状態の判断の後、何も書かずに 403 `email_password_closed`)・`POST /api/auth/links/signup` と券の見せ方・送信のメールの券(403 `email_password_closed`、設定の断りなので登録の失敗の監査に数えない)・忘れた / 再設定(持たない人と同じ 404 `account_not_found`、送らない。区分を明かさない)・本人のパスワードの設定 / 変更(403 `email_password_closed`)
- 変えない所: `POST /api/auth/password/account-status`・管理者が利用者のパスワードを決める `setAccountPassword`
- 利用者の引きは user の末端の finder `findUserById`(集約 userService を読むと reset から auth ↔ user の値の輪になる)

### ページの認可(proxy → 範囲の guard.ts → loader の access)

```
proxy (redirectProxy)  →  範囲の guard.ts(layout の Guard の境界)    →  _screen/loader.ts(createLoader の access)
URL ルール              ロール + ステータス + 行き先(親子 AND)          ページの access を評価してから取得、主体は getUser()
```

1. proxy(`src/proxies/redirect.ts`): 点 proxyRedirects の規則(`<ドメイン>/plugs/proxyRedirects/<名前>.ts`、サインアップモードの規則は user の `plugs/proxyRedirects/signupMode.ts`)で先にリダイレクト。セッションの判定は `resolveSessionUser`
2. 範囲の guard.ts(layout の隣。root は `src/app/guard.ts`): 方針(access・allowStatuses・redirectTo・forbiddenRedirectTo・returnBack・statusRedirects・setupRedirectTo)を字面で書き、layout は待たずに中身を `<Guard>` で包み(守りは境界の内側で確かめる。待つ間は root の guard.ts が渡す既定の ScreenWait)、`export const generateMetadata = guardMetadata(...)`(断られた訪問者にページの題名を出さない)。子は最寄りの親の `extend` で作る(親子 AND、狭めるだけ)
   - 上流の範囲: `(user)/(protected)`(利用者・管理者カテゴリ、`/login`、status 別の行き先)/ `admin/(protected)`(管理者カテゴリ、`/admin/login`、管理者 0 人なら `/admin/setup`)/ その `users`(admin ロール、`/admin`)/ `debug`(管理者カテゴリ + debugger、`/login`)
   - setup への誘導の判定は auth の `hasUserForAccess(access)`(範囲の access を満たしうる利用者が 1 人以上いるか、真偽値だけ)を wiring が作り手に渡す。guard.ts には行き先の値だけ
3. loader: 最寄りの guard.ts の `createLoader({ access, key?, load })`。範囲の方針とページの access を取得前に評価し、主体は `load({ getUser })` の `await getUser()`(DB 同期、呼んだ時に解きリクエスト内 1 回。範囲の全段とページが public の鎖は呼ばなければセッションを読まない)。本人の列が要るなら `requireUserRecord(await getUser(), "/login")`(user のサービス)

- 結ぶのは生成物 `src/wiring/pageGuard.ts`(`lib/pageGuard` の結び目 `wirePageGuard` + 点 pageGuardUser の auth の項目 `plugs/pageGuardUser/session.ts`、束に `hasUserForAccess` を含む)。書き方は [lib/pageGuard README](../../../lib/pageGuard/README.md) と [SCREENS §4](../../../lib/screens/README.md)
- page.tsx・Screen・layout にガード・取得を書かない。表示用の利用者は client の `useAuthSession`、ページ本文は loader の DTO
- 利用できない status の利用者を案内する画面(`/restricted`・`/reactivate`)は root の public の loader に `allowStatuses` を書いて受ける(public の `user` は既定で利用可能な status だけ非 null)
- `getSessionUser` は `cache()` 経由で、範囲の guard・loader・API の Factory・AuthSessionProvider が同じリクエストで呼んでも DB 引きは 1 回
- API ルート側の認可はファクトリーが構造的に強制する(`createDomainRoute` は serviceRegistry の `access`、`createApiRoute` は `access` 必須(public / authenticated / { roles, roleCategories } + allowStatuses)、本人データは `createMeRoute`)→ [routeFactory README](../../../lib/routeFactory/README.md)
- API の主体はリクエストごとに 1 回だけ DB 同期の `getSessionUser` で解き(点 routeFactoryUser の項目 `plugs/routeFactoryUser/session.ts`)、ハンドラには `ctx.user` で渡す。セッションの確認と再発行(`GET /api/auth/session`)は `session/refreshSessionResponse.ts`

### 置き場所の検査(lint `page-authz`、全 Tier で error)

- UI の場所はサーバーのデータを取らない(`page-authz/layout-no-server-data`。名前は互換のため据え置き): src/app の Screen・page.tsx・layout・`_layout/`・guard.ts・`_components/` の部品と `src/components`・`src/hooks`・features の components / hooks で、`services/server`・DB(`@/lib/drizzle`・`drizzle-orm` の値・`@/lib/firebase/server`・`firebase-admin`・`entities/drizzle` の表)を値で import しない。layout は loader も不可。型だけは可
  - 理由: UI で取ったデータは範囲の守りと loader の access を通った後のデータにならない。取得は loader へ集める
  - 名前付き例外は `AuthSessionProvider`(root layout の Provider。Cookie の解析とセッション解決の promise を作る)
- セッション・ガード API をページ層・UI・API で import しない(`page-authz/session-api-callsite`): `getSessionUser`・`getTokenOnlySession`・`resolveSessionUser(FromTokenOnly)`・`parseSessionCookie`・削除済みの `authGuard`・`requireCurrentUser`・`requireAuthenticated`・`requireAdmin`(fork の古い import を止めるため名前は残す)・pairedDevice の `getSessionDevice`・`deviceGuard`・`requireCurrentDevice`・`principalGuard`・`requireCurrentPrincipal`
  - 対象: `src/app` 全体(page・Screen・layout・`_layout/`・loader・guard.ts・`_components/`・API の route と補助ファイル)と UI 側。許可の場所は無い(ページの主体は createLoader の `ctx.user`、API の主体は Factory の `ctx.user`)。`AuthSessionProvider` は名前付き例外
- データに届く wiring の import の場所(`pnpm test src/wiring/wiring.test.mjs`)・`@/lib/pageGuard` の値 import は wiring だけ(lint `import-boundaries/page-guard-via-wiring`)・features の index.ts は services/server を値で再 export しない(`import-boundaries/domains-index-no-server-reexport`)
- 限界: 直接の import だけを見る。判定は `eslint-rules/page-authz.mjs`

### クライアントのセッション

- root layout の Provider の束 `src/wiring/AppProviders.tsx` が描く `AuthSessionProvider`(server)が Cookie を `resolveSessionUser` で解決し、`AuthSessionClientProvider` に初期値として渡す
- `AuthSessionClientProvider` は `useFirebaseAuthSync`(JWT はあるのに Firebase Auth が未サインインのとき `/api/auth/firebase-token` のカスタムトークンで再サインイン)と DAU 記録も担う
