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

## 先端での通し(D121、J114)

合流地点の先端 328aa3a92(D121 の後、D122-D139 の直しまで)で同じ写しをやり直した。手順は legacy-drop の告知の今の形(5c・5d・6a-6e)どおり: 先端まで 1 回の取り込み → 本体へ合流(配備の代わり = 写しの開発サーバー)→ 押す前のメールの書き換え → 足すだけの db:push 1 回 → identity-check と退会の重複の hard-delete → auth:switch → 試しの一覧。合流 2・push 2 は無い。

### 準備(前回と同じ)

- PostgreSQL 18.7(pgdg の deb + liburing2 を `dpkg -x`、127.0.0.1:55433、`-k ''`)。フォークの DB(サーバー 17.12)を 1 回だけ `pg_dump --format=custom`(23.3 MB)→ 手元へ。users 99・public の表 151(前回と同じ)、古いコードで db:push:check 差分なし(門で飛ばす表 10)
- clone(HEAD 27465ff99)、origin を外し upstream = 合流地点。env: DATABASE_URL / READONLY を手元、APP_BASE_URL = http://localhost:3002、LINE_PROVIDER_ID = j100-copy-placeholder、外へ出る鍵(RESEND・SENDGRID・LINE_MESSAGING_*・X_API_*・X_ACCESS_*・決済の秘密・ANTHROPIC)を空
- 古いコードで試しの行: agent-admin@example.test(dev-admin、既存の local の管理者)・j100-existing@example.com(管理画面の一般ユーザー追加 = `POST /api/user { data }`、users 49d60c46、Firebase のアカウント)
- 本番の設定はメンテが入ったまま(前回と同じ)

### 取り込み(作業の枝 copy-run、サブエージェント)

- 先端の 1 回の合流 5fa384d33(フォークの直しも同じ merge のコミット)+ 台帳 38ff45045(告知 20 件、incoming は空に)。本体へ 0c52e2d0f
- ぶつかり 11: project.md・vercel.json = フォークの物(cron を pro の形で生成し直し: auth-intent-reconcile・outbox-dispatch・provider-event-replay)/ backend-selection.json = 手で `{"auth":"firebase","mail":"sendgrid"}` / intake.txt = 両方 / 生成物 5 = 上流を取り作り直し / 上流が消しフォークが変えた onDemoUserCreated.ts・userCleanupHandlers.ts = 消す
- フォークの直しは前回の一覧と同じ(userMetricsRow を executeWrite で・トリガーを消す移行・userItemPendingConvert・demoInitialCoin・strict-maintenance と freeze の宣言・/entry の loginEntries・シミュレーターの createIdentitylessUser・userProfile の maxLength・マイページの LINE / X と外す hook・当選報告・ランキング・userHub・SignupInfoBand・legal の enactedAt)
  - 前回と違う所: userLineProfile の規則・スイッチ・required はそのまま(先端に在る、D121)。自前の maintenance.allowedPaths の上書き・codeValues のメンテは無かった。引退した名前(lostOnRejoin・rejoin_required・defaultDisplayName・resendGapSeconds など)を使うフォークのファイルは無かった
- 検査(1 回): lint error 0・`pnpm check extensions` 通る・ownership 合格。typecheck の誤り 15 は全部上流のファイル(下の所見 1、先端の物そのもの)

### メンテ(写しの手元の DB)

1. 配備の代わり: 先端の本体で開発サーバー、/api/health guards.authSwitch 1(メンテは本番の値のまま入っている)
2. 押す前(5c・5d): 生のメールが同じ組 3 → SQL で書き換え。管理者 2 人(18b6a40d・a34333f0)= `+admin`(D95)、退会・論理削除の google.com 019b1784 = `withdrawn-019b1784.<local>@<domain>`(`+` なし)→ 重なり 0
3. **db:push 1 回: 39 文、DROP の文は無い**(DROP NOT NULL の 2 文だけ = users provider_type / provider_uid の制約を緩める)。CREATE TABLE 13(auth の 8・legal_terms_consents・message_promotion_consents / _events・outbox_jobs・provider_event_receipts)・外部キー 8・索引 16(users_email_uq を含む)→ **db:push:check 差分なし**(門で飛ばす表 9)。boardgame-site の 2 回目と同じ 39 文
4. 6c: identity-check = 埋め戻し前の不足(missingIdentity 93 ほか)と triggers 1(フォークの userMetrics のトリガー)→ 告知 user-lifecycle の移行 `pnpm task userMetrics:drop-user-create-trigger`(配備の後に流す物、dropped)→ 019b1784 を `user:hard-delete`(dry-run の後)→ 送り箱 0(身元がまだ無いので提供元の削除は積まれない)→ identity-check: emailCollisions 0・heldByOther 0・triggers 0(残りは埋め戻しの前の不足だけ)
5. **auth:switch 1 回目で succeeded**(runId f7614c4e-4f77-4cdd-9289-d23d76a938f6、310,860 ms): バックアップ 39,042 B・埋め戻し(users 99 読み・身元 92・許可 92・パスワード 5、line 身元 1 + 許可 + 情報 1、x 身元 1 + 許可 + 鍵 1 + 情報 2、飛ばす: デモ 5・シミュレーター 2、googleMissing 0)・check ok・仮の行 0・保存済みのメールの正規化 96 読み・0 書き直し・段を戻した
   - 前回 1 回目で落ちた X の token_expires_at の埋め戻しは通った(上流の直しが効いた)
   - 後: 身元 firebase 87・local 5・line 1・x 1、許可 login 92・notify 1・api 1、パスワード 5、鍵 1、情報 3、送り箱 0、users 有効 98・退会 1
6. 試しのために写しの設定のメンテを外した(settings の maintenance.enabled → false、SQL)。新規登録は写しだけ signup: true

### 試しの一覧(写しの開発サーバー http://localhost:3002、API。リンクの行は既知の値のハッシュで入れた)

| 試し | 結果 | 中身 |
| --- | --- | --- |
| 自前の管理者のログイン | 通る | POST /api/auth/local/login 200(写した身元と資格)→ /admin 200 |
| 既存のメールの利用者 | 通る | j100-existing: Firebase の REST の ID トークン → POST /api/auth/firebase/login 200、同じ users.id |
| 再設定 | 通る | POST /api/auth/password/reset 200 → 新しいパスワードでログイン 200、古いパスワードは INVALID_LOGIN_CREDENTIALS |
| メールの変更 | 通る | j100-existing → j100-changed: POST /api/auth/links/email-change 200 → 新しいアドレスでログイン 200(同じ users.id) |
| 新規登録 | 通る | 続ける → 券 → 本登録の送信 200(j100-signup、baec261d、Firebase の身元 + login の許可 + user_metrics の行 = executeWrite の直しが効く) |
| /entry | 一部 | フォークは signupMode normal で 307 → /signup。entry の文脈のリンク → 券の entry "entry" → 送信 200(j100-entry、8274eb68) |
| 退会者のログイン(D124) | 断る | j100-signup を退会 → Firebase のログイン = 403 account_unavailable『このアカウントは利用できません』(セッションなし) |
| 退会者の戻り | 通る | 同じアドレスの登録: 券 rejoin true・名前の初期値は空(前の名前を出さない、D123)→ 送信 200 rejoin true、同じ users.id で active、監査 user.rejoined |
| 管理者の削除の人のアドレス(D122) | 断る | j100-entry を管理画面の削除(論理削除)→ そのアドレスへリンクを送る = 403 email_unavailable(リンクの行なし)、ほかの人のメールの変更 = 409 email_taken。example.com はこのフォークの spamGuard が使い捨てと判定して黙って sent を返すので、写しだけ行のアドレスを gmail の形に変えて試した |
| セキュリティの知らせ(D129-D131) | 通る | 管理画面のプレビュー: passwordChanged = 固定の文 + 『お問い合わせ先: {{contactEmail}}』、IP の行と心当たりがある場合の段落なし。accountLocked も IP・ifYou なし。送った知らせ(再設定・メールの変更)は配達 unknown(鍵を空にした) |
| 503 の守り | 開いた | どの試しも 503 auth_switch_pending にならない |
| 画面 | 一部 | /login・/signup・/auth/continue・/mypage・/mypage/connections・/mypage/account 200。/mypage/line・/mypage/x はフォークの規則が既定の閉(本番と同じ) |
| LINE / X / Google の利用者・LINE の通知・メールが届く・メールの無い利用者 | 本番のメンテで | 写しに提供元の戻り先と送る鍵が無い・demoLogin 閉 |

- 送り箱: 試しで積まれたのは退会の auth.revokeSessions(done)だけ

### 片付け

- 試しの Firebase のアカウント 3 つ(j100-changed・j100-signup・j100-entry、メールを確かめてから削除)→ project の j100-* 0(全 123 = 前回の終わりと同じ)。ほかの利用者のアカウントに触っていない
- 開発サーバー・PostgreSQL を止め、DB の写し・バックアップ・データ・clone・道具を消した。フォークのチェックアウトは git status 空・HEAD 27465ff99 のまま、フォークの DB は pg_dump の 1 回だけ読んだ

### 前回からの違い

- 合流 14 区切り + 連なり 2 回 + push 2 回 → 合流 1 回 + 足すだけの push 1 回(DROP の文なし)。切り替えは前回 2 回目、今回 1 回目で成功
- 告知の順(押す前は SQL の書き換えだけ、identity-check と hard-delete は押した後・切り替えの前)が通った。hard-delete は埋め戻しの前なので提供元の削除は積まれない
- typecheck の上流の誤りは前回 9 → 今回 15(下の 1、直した)

### 所見(先端の告知と上流)

1. **先端の typecheck の誤り 15 = この組の作業票の誤り 3 つ**(J114 の枝 48889b1cd で直した、直した後 0): src/domains/core/auth/services/server/identity/sharedAccount.ts:18 の import `../issuerReading`(実際は identity/issuerReading.ts、J106)= 削除・退会・セッションの取り消しの道のモジュールが読めず、写しは仮の直しで続けた / connections.test.ts:272 の見本の intent(J108)/ messages.test.ts:131 の cases の型(J111)
2. fork-entry の告知 .notices/20261130-133000-fork-entry.md の 3 が、oripa-do に createIdentitylessUser へ providerType "local"・providerUid を渡す形をまだ書いている(先端は提供元の鍵を取らない)
3. 告知の verify の grep が上流自身の行に当たる: connections の `loginMethods`(src/domains/core/user/components/admin/AdminUserManageModal/AuthTabContent.tsx:41・src/lib/authBackend/README.md:9・connectionProviders/types.ts:2・extensionPoints.ts:51)、signup-flow の `pre-register`(src/lib/routeFactory/README.md:112)、account(src/domains/core/auth/API.md:167)、provider-migration(src/lib/line/README.md:31)
4. legacy-drop の 9 がランキングに findByXUserId / readInfos(batch)を名指すが、多くの利用者の X のアカウントをまとめて読む口が無い(findByUserId を利用者ごと、前回と同じ)
5. 配備(6a)から push(6b)の間、起動の確かめ authSwitchPending が auth_identities の無い DB に問い合わせて error のログを出す(Failed query)。押した後は出ない。本番の配備のログに 1 回ずつ出る
6. D122 の断りの details.contactPath が null(oripa-do は withdrawnRefusal.contactPath を持たない)= 問い合わせの道の無い断りになる。フォークが値を決める
7. 管理画面のプレビューの HTML で、欄の印 `<span data-field="notYou">` が `<strong>` の中で開き、その外で閉じる(`<strong><span …>お心当たりがない場合:</strong><br/>…</span>`)。送るメールには印が無いので影響はプレビューの欄の選びだけ
8. フォークの門の規則 mypageLine のコメント「画面が LINE の連携(userLineProfile)を読む」は、画面が auth の readInfos を読むようになって合わない(dependsOn は D121 でそのまま)

### 写しのコミット(J114、写しと一緒に消えた)

- copy-run: 合流 5fa384d33・台帳 38ff45045・上流の import の仮の直し 14570f908(J114 の枝 48889b1cd と同じ直し)
- main: 合流 0c52e2d0f
