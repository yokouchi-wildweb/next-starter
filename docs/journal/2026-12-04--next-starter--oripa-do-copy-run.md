# 2026-12-04 oripa-do の写しの通し(S11、J100)

> owner: next-starter

計画書 02 の S11(order 42、guild.copyRun)。oripa-do の写しで、上流の合流地点 build/20261111-131531-backend-auth.1-s02(f091aac09)の 01 と 02 を /flux で取り込み、手元の DB の写しでメンテの手順を通した。boardgame-site の通し(docs/journal/2026-12-04--next-starter--boardgame-site-copy-run.md)の後で、その教訓を先に入れた。

## 準備

- PostgreSQL: oripa-do の DB(Neon)はサーバー 17.12。pgdg の pool から 18.7 のサーバー・クライアント・libpq5、Ubuntu の pool から liburing2 を `dpkg -x` でスクラッチに広げた(入れていない)。18 の pg_dump は 17 のサーバーを読める
  - initdb(trust、127.0.0.1:55433、`-k ''` = TCP だけ)
- 写し: oripa-do を clone(HEAD 27465ff99、本体の git status は空のまま)、origin を外し、upstream = 合流地点の worktree のパス
  - `.env.development` を写した(`.env.production` は写していない: 写す操作が断られた。写しは開発の env だけで動く)
  - DATABASE_URL と DATABASE_URL_READONLY を手元へ(READONLY も本番を指していた)、APP_BASE_URL = http://localhost:3002
  - 外へ出る鍵を空にした(Q2): RESEND_API_KEY・SENDGRID_API_KEY・LINE_MESSAGING_*・X_API_*・X_ACCESS_*。LINE_LOGIN_*・X_OAUTH2_*・Firebase は残した
- DB の写し: フォークの DATABASE_URL を 1 回だけ `pg_dump --format=custom`(23.3 MB)→ 手元へ pg_restore。users 99・public の表 151。写しの今のコードで `pnpm db:push:check` = 差分なし(門で飛ばす表 10)
- 前の users(provider_type / role / status: 件数): email debugger active 15・user active 71・user withdrawn 1 | local admin active 5・simulator active 2 | google.com user withdrawn 1 | custom user active 4(デモ)
  - デモ 5、user_line_profiles 1、user_x_profiles 1(token_expires_at に値あり)、ロックの列はどれも null
  - 本番の設定はメンテが入ったまま(settings の maintenance.enabled = true)
- 既存の利用者の試しの行(Q1、写しの古いコードで作った):
  - 管理者: agent-admin@example.test(`pnpm workflow dev-admin run` = 既に在った local の管理者)
  - メールの利用者: j100-existing@example.com(管理画面の一般ユーザー追加、users 9ae75cba-87de-46c6-a16c-12a490b136bd)

## /flux(写しの作業の枝 copy-run、サブエージェント)

- 入る区切り 14 + 告知の無い末の merge(incoming.mjs): auth-port・user-lifecycle・auth-session・strict-maintenance・fork-entry・demo-expiry・eslint-gitignore-optional・tools-recovery-note・profiles-tool-unknown-keys・notice-amend・freeze・provider-sync・promotion-consent・legacy-drop(連なり 02-4..02-10)・末 f091aac09
- 合流 1 = cutover の告知を直したコミット edf62a77a まで、合流 2 = legacy-drop 3e29567cf と末 f091aac09
- この機械の git は 2.34 で、`git merge-tree --write-tree` の衝突の見通しは使えなかった(2.38 から)

### 区切り 1-9

- 1 auth-port: 選択表のぶつかりはフォークの物を取り、`backend-selection fill`("auth": "firebase")を生成の作り直しより先に流した(boardgame-site の教訓。そのまま通った)
- 2 user-lifecycle: 上流が消した onDemoUserCreated.ts・userCleanupHandlers.ts を消し、フォークの直し:
  - userItem の片付けの項目を userItem/plugs/userLifecycle/userItemPendingConvert.ts へ
  - デモの初期コイン(.replace)を userHub/plugs/userLifecycle/demoInitialCoin.ts(created、作成の取引の中)へ
  - userMetrics の行を作る DB トリガーを、節目の項目 userMetrics/plugs/userLifecycle/userMetricsRow.ts(created で行を作る・attributesChanged で名前・メール・電話・ロールを写す)に替え、トリガーを消す移行 userMetrics:drop-user-create-trigger を足した(写しの DB では区切り 12 の時に流した: トリガーと関数 1 → 0)
  - 生成の作り直しがこれらを要したので、直しは merge のコミットの中に入った
- 3 auth-session・7 eslint-gitignore-optional・8 tools-recovery-note: きれいに合流、直しなし
- 4 strict-maintenance: direct-sale の購入の戻りと coin-balance-daily-snapshot の cron に maintenance "always"、raid の distribute-rewards は "pass"
- 5 fork-entry: /entry の EntryScreen が loginEntries を EntrySignupSection へ渡す。シミュレーターの利用者を作る route は createIdentityUser で仮につないだ(告知の名指す createIdentitylessUser はこの時点に無く、連なりの 8fec5cfb8a で入る。連なりで直した)
- 6 demo-expiry: 生成物 userLifecycle.ts を作り直し(フォークの項目は残る)。フォーク自前の期限切れの片付けは無い
- 9 profiles-tool-unknown-keys: `pnpm check domain-tables` が落ちた。フォークが古い道具を流した時に core/userProfile の entity.json の 10 項目へ maxLength が写っていた → 外した
- 区切り 5 の後: typecheck 8・lint 1 の誤りは全部上流のファイル(上流 2f28fb18 自身と同じ、区切り 7 の d7b6bd88c4 で直る)。区切り 9 の後: typecheck 0・lint 0(変えた 303 ファイル)、持ち主の確かめ 0
- `pnpm check notices` はフォークが前から持つ告知 .notices/20261130-095338-relay-cc-leave-hotfix-2.md で落ちる(フォークの元の HEAD でも同じ。履歴をまとめ直したコミット 5c7aac3a のため)

### 区切り 10-13

- 10 notice-amend: きれいに合流。fork-entry の codemod を流し直したが動かす物は無かった
- 11 freeze: フォーク自前の GET の route 148 を調べた。読むついでに書く 6(と cron の 5、task.ts に従う)。告知が名指していない物ばかり:
  - 財布の行を作る GET 4(/api/gacha-machine/[id]/playability・/api/gacha-list・/api/gachaMachine/unavailable-search・/api/admin/shipping-request/user-summary)→ maintenance { write: "pass", display: "json" }
  - /api/me/step-ups(と [id])の時間切れの片付け(stepUp/services/server/read.ts)→ runLossyWrite
  - registerUserDirtyFlush.ts の user_metrics の計算し直し → runLossyWrite
- 12 provider-sync: vercel.json はフォークの物を戻し、cron を Pro の形で作り直した(outbox-dispatch・auth-intent-reconcile)。DB: `pnpm db:push` 3 表 → 差分なし
- 13 promotion-consent: incoming.mjs の的 4be51a29 は脇の枝の上 → それを合わせる上流の merge 48de4380 まで取った(上流の 15 コミット)。DB: 2 表 → 差分なし。messagingPromotionEmail は既定の閉

### 連なりの前半(02-4..02-9、合流 1 の点 edf62a77a)

- 1 回の合流。project.md・vercel.json はフォークの物、生成物 6 つは上流を取り作り直し
- フォークの直し:
  - マイページの LINE: 表示は auth の listNotifyRecipients + readInfos(用途 notify)、つなぐリンクは /api/auth/connections/line/start?use=notify
  - マイページの X: userXProfileService.findByUserId、リンクは /api/auth/connections/x/start?use=api
  - 連携を外す hook(useUnlinkLine / useUnlinkX)→ removeMyConnectionUse(line/notify・x/api)
  - 当選報告: つなぎ直しの URL を connections の start へ、確かめの route は getValidClient().account
  - getMachineUserRanking: UserXProfileTable の join をやめ、findByUserId を利用者ごと(ページの最大 100 人)
  - userHubService: fetchLinkedXAccount を findByUserId に、providerType の項目を loginIssuers(loginIssuersOf)に替え model.ts も
  - SignupInfoBand: 発行元の名前を出す(見出し「登録経路」→「ログインの方法」)
  - シミュレーターの利用者: createIdentitylessUser(via admin)= 区切り 5 の仮のつなぎを閉じた
  - legal: 規約・プライバシー・特商法に enactedAt「2025年7月10日」(写しの仮の値)
  - 使われなくなった eslint-disable 3 つを外した
  - env: LINE_PROVIDER_ID・GOOGLE_OAUTH_CLIENT_ID / SECRET を空で足した
- 検査: フォークのファイルの誤りは 0。typecheck 9・lint 28 の誤りは全部上流のファイル(上流 edf62a77a 自身と同じ)

### フォークが決めること(写しでは上流の既定か、そのままにした)

- デモの初期コインの項目が落ちるとデモの利用者の作成ごと落ちる / userMetrics の項目は必須 / attributesChanged は状態を写さない(状態は refresh の cron に任せる)
- strict-maintenance の always / pass の分け方。財布の GET は厳しい段で止まる(pass)、step-up の片付けは失ってよい書き込み
- loginEntries は未設定(鍵のある提供元の全部)。/entry に上流の LoginEntries が出る
- guestExpiry は閉のまま
- マイページの LINE / X はフォーク自前の画面のまま作り直した(上流の /mypage/connections に替えていない)
- SignupInfoBand の見出し、legal の enactedAt の値(特商法には今まで日付が無かった)
- 自前の /signup/complete は entry を読まず、文言はそのまま
- mypageLine は自分のスイッチだけで開閉(合流 2 で userLineProfile への依存が消えた)

## メンテ(写しの手元の DB)

- 実在の利用者のメールはこの記録では伏せた(利用者 A・B・C)。行は users.id の頭で示す

1. 合流 1: copy-run(7531dc65d7)→ main(b664a019e8)
2. push 1: auth_* の表・legal_terms_consents・users の provider_type / provider_uid の DROP NOT NULL・provider_event_receipts の attempt_count / last_error・外部キー・索引 → db:push:check 差分なし(門で飛ばす表 9)。告知の push 1 の説明に provider_event_receipts の 2 列が無いのは boardgame-site と同じ
3. auth:identity-check(切り替えの前): emailCollisions 3(adminGeneral 2)。直し:
   - 利用者 A のアドレス: 有効の一般 019b2663(email)と local の管理者 18b6a40d → 管理者のメールを +admin(SQL、D95)
   - 利用者 B のアドレス: 有効の debugger 019b4381(email)と local の管理者 a34333f0 → 管理者のメールを +admin(SQL、D95)
   - 利用者 C のアドレス: 退会の google.com 019b1784 と有効の debugger 019b86e0 → 019b1784 を `pnpm task user:hard-delete -- --users <id> --reason "…"`(dry-run の後)。outbox_jobs 0 を確かめた
   - 直した後: emailCollisions 0・adminGeneralPairs 0(missing* は埋め戻しの前なので残る)
   - LINE_PROVIDER_ID はフォークに無い → 写しは仮の値 j100-copy-placeholder
4. auth:switch(--backup-to=スクラッチ、--app-url=http://localhost:3002、守り 1)
   - 1 回目: backfill で `value.toISOString is not a function`(status unknown、取引は戻り、段は戻った)。当たったのは user_x_profiles の 1 行の token_expires_at(ロックの列はどれも null)= boardgame-site で見つけた上流の不具合と同じ。写しだけ asDate で直した(e24db0d19f)→ `pnpm task --resolve <runId> failed`
   - **2 回目: succeeded**(runId 4244aae9-ec93-42e6-835f-f9366dcb1a91、311 秒、バックアップ 50,624 B)
     - backfill: users 99 読み・身元 92・パスワードの資格 5 を書き直し、line の身元 1、x の身元 1 + api の許可 + 鍵 1 + 情報 2。飛ばす: デモ 5・シミュレーター 2。googleMissing 0
     - check ok → 仮の行(pending)0 件 → 段を戻した(= フォークの元の値、メンテ中のまま)
   - 切り替えの後: 身元 firebase 87・local 5・line 1・x 1、許可 login 92・notify 1・api 1、パスワード 5、鍵 1、情報 3。outbox_jobs 0(仮の行が無く Firebase の削除は積まれなかった)
   - 試しのために写しの設定のメンテを外した(settings の maintenance.enabled → false、SQL)

## 試しの一覧(写しの開発サーバー http://localhost:3002、Playwright。メールは出ない = リンクの行を既知の値のハッシュで入れた)

- このフォークは新規登録を閉じている(スイッチ signup: false → /signup-closed、設定 signupMode normal で /entry も /signup へ送られる)。登録の試しのために写しだけ signup: true にし、試しの後に戻した
- /signup の画面から j100-ui@example.com で送ると「確認のメールを送りました」と出るが、リンクの行は作られなかった(spamGuard の使い捨ての確かめが example.com を黙って止める作り)= 送られていない

| 試し | 結果 | 中身 |
| --- | --- | --- |
| 自前の管理者のログイン | 通る | agent-admin@example.test(写した身元とパスワードの資格)→ /admin |
| 既存のメールの利用者 | 通る | j100-existing(切り替えの前に作った人、切り替えが作った身元)→ Firebase のログイン → セッション 9ae75cba |
| 再設定 | 通る | 新規登録が閉じたままで。リンク → 新しいパスワード → そのままログイン、ログアウトして新しいパスワードでもう一度 |
| メールの変更 | 通る | 新規登録が閉じたままで。j100-existing → j100-changed@example.com(続ける →「変更しました」)→ 新しいアドレスで同じ人にログイン |
| 新規登録 /signup | 通る(直しの後) | 1 回目は本登録の送信が 500(下の「フォークの直しの漏れ」)。直した後: リンク → 続ける → 本登録 → 利用者 2b54c48f・身元・login の許可・user_metrics の行・セッション |
| 新規登録 /entry | 一部 | /entry の画面は signupMode normal で /signup へ送られる。entry の文脈のリンクの行で登録が通り(d70f49f4、complete?entry=entry)、ようこそはフォーク自前の画面の文言 |
| 退会者の戻り | 通る | /mypage/withdraw で退会 → 同じアドレスの登録 →『以前のアカウントで再開します』→ 同じ users.id で active、監査 user.rejoined。途中で IP ごとの登録の回数に当たり(429、フォークの「重複したユーザー登録」の案内が出る)rate_limits の ::1 の 4 行を消した |
| メールの無い利用者 | 試せない | メールの無い人はデモの利用者だけで、このフォークは demoLogin 閉 |
| 503 の守りが開いた | 通る | ログイン・本登録の送信・再設定・メールの変更・続けるのどれも 503 にならない |
| 既存の LINE / X / Google の利用者・LINE の通知・メールが届く | 本番のメンテで | 写しでは提供元の管理画面に localhost の戻り先が無く、送る鍵は空にした |

- 送り箱: 試しで積まれたのは j100-existing の再設定の auth.revokeSessions(done)だけ
- 登録の画面の規約の行が「利用規約 2025年7月10日・privacy 2025年7月10日」(プライバシーの名前が訳されていない)

### フォークの直しの漏れ(写しの試しで見つけて直した)

- 区切り 2 の userMetricsRow.ts の INSERT が `tx.execute` のままで、上流の書き込みの見張りが `UnmarkedWriteError`(executeWrite を通っていない)で落とした = 利用者を作る全部の道(登録・管理画面の追加・シミュレーター)が 500。`executeWrite(tx, sql, { registration: "userMetrics", ids: [userId] })` に直した(copy-run e22d4e8e0f)。フォークの /flux でも同じ直しが要る

## 合流 2 と push 2

- 連なりの後半: copy-run で legacy-drop 3e29567cf(2520bbdd12)と末 f091aac09(85687f2a00)の 2 つの合流。ぶつかりは生成物 3 つだけ
  - フォークの直し: 門の規則 mypageLine の dependsOn ["userLineProfile"] を外す、switches.config.ts の userLineProfile を外す、featureGate/required/userLineProfile.ts を消す(上流が規則を消したので generate extensions が止まった)、シミュレーターの route の createIdentitylessUser から提供元の鍵を外す、userHub のコメントの localPassword を言い換え(verify の grep)
  - ほかの消えた約束(USER_PROVIDER_TYPES・findByIdWithSecrets / clearLockState・drainSeconds・RegistrationMethod・lib line / x の OAuth の道具・linkedProviders・createEmailLink・テストの providerUid)はフォークに当たり無し
  - typecheck 9・lint 14 の誤りは全部上流と同じファイル(上流 f091aac09 自身と同じ)。`pnpm check extensions` 通る、legacy-drop の verify の grep 空、持ち主の確かめ 0
- 合流 2: copy-run → main(b75217139a)。ぶつかり 1: main の写しの仮の直し(backfill.ts)と上流の削除 → 削除を取った
- push 2 の前: 正規化したメールの重なり 0、正規化の形でないメール 0
- push 2: 13 文(user_line_profiles / user_x_profiles の DROP、users_provider_type_uid_idx の DROP、users_email_uq(email、WHERE email IS NOT NULL)、users の 6 列の DROP、enum user_provider_type の DROP)。データ消失の文なので `pnpm db:push -- --force`(写しの手元の DB)→ **db:push:check 差分なし**
- push 2 の後の確かめ: 自前の管理者のログイン(/admin)、既存のメールの利用者(j100-changed、同じ users.id)。/api/health に guards が無くなった

## 片付け

- 試しで作った Firebase のアカウント(oripa-do の本番の project、メールが j100-*@example.com であることを確かめてから firebase-admin で削除): j100-changed(元 j100-existing、nNCLcVXXMoXZ1HuzxUksCxZZiHo2)・j100-signup(LPfWcE0QgVMaxLpJeiWFnSufTlx1)・j100-entry(cZeS79VyZ1fDpCCYDmOikLMNDum1)。削除の後、project に j100-* のアカウント 0(全 123)
- 試しが Firebase に書いた物はこの 3 つだけ(作成・パスワードの変更・メールの変更・セッションの取り消し)。ほかの利用者のアカウントに触っていない
- 開発サーバー・PostgreSQL を止め、DB の写し・切り替えのバックアップ 2 つ・データの場所・写しの clone と作業の枝・PostgreSQL の道具を消した。Playwright の写し(.playwright-mcp のこの通しの分)も消した
- フォークのチェックアウト: git status 空・HEAD 27465ff99 のまま。フォークの DB は pg_dump の 1 回だけ読んだ

## フォーク(oripa-do)が自分の /flux とメンテでする事(この写しで分かった物)

- 区切り 1: `pnpm workflow backend-selection fill` を生成の作り直しより先に
- 区切り 2: 節目の項目の書き込みは executeWrite で(userMetricsRow.ts)。トリガーを消す移行は配備の後に本番で流す
- 区切り 9: core/userProfile の entity.json に写った maxLength を外す
- freeze: 財布を作る GET 4 と step-up の片付け、user_metrics の計算し直し(告知が名指していない)
- provider-sync / promotion-consent: db:push(上の表)
- 連なり: マイページの LINE / X・連携を外す hook・当選報告・ランキング・userHub・SignupInfoBand・シミュレーターの利用者・legal の enactedAt(本物の日付)
- 合流 2: mypageLine の依存・userLineProfile のスイッチと required を外す
- メンテの前に:
  - LINE_PROVIDER_ID を入れる(LINE の管理画面の提供者の ID)
  - メールの重なり 3 組の直し(管理者 2 人のメールの付け替え、退会の重複 1 人の user:hard-delete)
  - 上流の埋め戻しの不具合(下の 1)が直るまで、X の行の token_expires_at で auth:switch が落ちる
- 本番はメンテが入ったまま(maintenance.enabled true)。切り替えは段を元の値(入ったまま)に戻す。新規登録は閉じたまま(signup: false)

## 上流の不具合・気になる点(写しで見つけた物)

1. **auth:switch の埋め戻しが timestamp で落ちる**(boardgame-site と同じ、まだ合流地点で直っていない): src/domains/core/auth/services/server/identity/backfill/backfill.ts:301-302(locked_until / last_failed_login_at)と :427(user_x_profiles.token_expires_at → expires_at)。oripa-do は X の行の token_expires_at で当たった
2. cutover の告知: push 1 の説明に provider_event_receipts の attempt_count / last_error が無い(boardgame-site と同じ)
3. legacy-drop の告知: フォーク自前の門の規則・スイッチの鍵・required が userLineProfile を名指していると generate extensions が止まることを書いていない
4. fork-entry の告知: 直した本文が名指す createIdentitylessUser は、その区切りの時点の上流に無い(連なりの 8fec5cfb8a で入る)
5. profiles-tool-unknown-keys の告知: required_actions「なし」だが、古い道具を流したフォークは entity.json に maxLength が残り `pnpm check domain-tables` が落ちる
6. 上流の区切り 5 の点(2f28fb18)そのものが typecheck 8・lint 1 で落ちる(区切り 7 の d7b6bd88c4 で直る)
7. 合流地点の先端 f091aac09 の typecheck の誤り 9・lint の誤り 14(boardgame-site の記録の 6・7 と同じ物): dev-admin/run.ts:43、createWithIdentity.ts:68、messagingChannels/line/index.ts:19(2 つ)、settingService.ts:95-96、テスト 3 / `@/lib/passwordHash/rule` の entry/only-entries ほか
8. 書き込みの見張り(UnmarkedWriteError)は開発でだけ投げる: フォークの節目の項目の生の execute は、本番の配備では見張りが無く通る(キャッシュの印が積まれないだけ)ので、開発で試さないと気づけない
9. 小さい物:
   - 告知の verify の grep が上流自身の行に当たる(auth/README.md:32 が /api/auth/line|x/* を書いたまま = provider-migration の grep)
   - auth に多くの利用者の身元を発行元ごとにまとめて読む口が無い(X のランキングが利用者ごとの呼び出しになる)
   - 登録の画面の規約の行でプライバシーの名前が「privacy」のまま
   - `pnpm task` が DATABASE_URL を export しないと task_runs の記録で空の URL を見ることがあった(写し、区切り 12 の時点。後で直っているかは未確かめ)
   - /flux の衝突の見通し(git merge-tree --write-tree)は git 2.38 から。この機械は 2.34

## 写しのコミット(copy-run と main、写しと一緒に消えた)

- copy-run: 区切りごとの merge +「flux: <区切り> を取り込む」、連なりの直し、userMetrics の executeWrite の直し、合流 2 の 2 つ
- main: 合流 1(b664a019e8)・埋め戻しの仮の直し(e24db0d19f)・userMetrics の直しの合流(434fd62197)・合流 2(b75217139a)
