# 2026-12-04 boardgame-site の写しの通し(S11、J99)

> owner: next-starter

計画書 02 の S11(order 42、guild.copyRun)。boardgame-site(repo_id boardlist)の写しで、上流の合流地点 build/20261111-131531-backend-auth.1-s02(2297ae6e6)の 01 と 02 を /flux で取り込み、手元の DB の写しでメンテの手順を通した。

## 準備

- PostgreSQL: フォークの DB(Neon)はサーバー 18.7。17 の pg_dump は版違いで止まった(`aborting because of server version mismatch`)ので 18 に替えた
  - pgdg の pool から `postgresql-18_18.7-1.pgdg22.04+2`・`postgresql-client-18_18.7-1.pgdg22.04+2`・`libpq5_18.7-1.pgdg22.04+2`、Ubuntu の pool から `liburing2_2.1-2build1`(18 のサーバーが要る)を `dpkg -x` でスクラッチに広げた(入れていない)
  - initdb(trust、127.0.0.1:55432)。Unix ソケットの場所はスクラッチのパスが 107 バイトを超えて作れないので `-k ''`(TCP だけ)
- 写し: boardgame-site を clone(HEAD e7e124317、本体の git status は空のまま)、origin を外し、upstream = 合流地点の worktree のパス。`.env`・`.env.development` を写し、DATABASE_URL を手元、LINE_MESSAGING_* を空(Q2)、APP_BASE_URL = http://localhost:3110
- DB の写し: フォークの DATABASE_URL を 1 回だけ `pg_dump --format=custom`(685,800 B)→ 手元へ pg_restore。users 23・public の表 83。写しの今のコードで `pnpm db:push:check` = 差分なし(門で飛ばす表 28)
- 前の users(provider_type / role / status: 件数): email user pending 1・active 6・withdrawn 1 | local admin active 1・withdrawn 1 | google.com admin active 1 | google.com user pending 4・active 4 | line user active 2・withdrawn 1 | custom user withdrawn 1
- 既存の利用者の試しの行(Q1、写しの古いコードで作った):
  - 管理者: agent-admin@example.test(`pnpm workflow dev-admin run` = 既に在った local の管理者)
  - メールの利用者: j99-existing@example.com(管理画面の一般ユーザー追加、users a84aecd8-104b-4a30-9d0d-34c8ccd570c4、Firebase uid 2rdTTb1p7yXAUzLXOZASdfcuGQp1)

## /flux(写しの作業の枝 copy-run)

- 入る区切り 14 + 告知の無い 1 コミット(incoming.mjs): auth-port・user-lifecycle・auth-session・strict-maintenance・fork-entry・demo-expiry・eslint-gitignore-optional・tools-recovery-note・profiles-tool-unknown-keys・notice-amend・freeze・provider-sync・promotion-consent・legacy-drop(02-4..02-10 の 7 告知の連なり)
- 合流 1 = cutover の告知のコミット 70ea34fca まで、合流 2 = legacy-drop 3e29567cf(+ 2297ae6e6)

### 区切り 1-5(サブエージェント、上流の先端の道具 selfKeep・区切りの生成の作り直し・区切りの外の確かめ・台帳の道具を使った。区切りの外の変更は毎回 0)

- 1 auth-port: きれいに合流。`backend-selection fill` で "auth": "firebase"。告知どおりに動かなかった: 合流の後の生成の作り直しが告知の手順 1 より先に走り、selfKeep が戻したフォークの選択表に auth の鍵が無いので `generate extensions` が exit 1(「口 auth の鍵が無い」)→ fill を先に流して通った(/flux の手順の順の穴: 告知が選択表の鍵を足す時は fill が先)
- 2 user-lifecycle: 生成物 district-map.jsonl のぶつかりだけ(上流を取り、作り直し)。手順 4 の当たり demoUserPrune.ts(userBase で生の SQL の削除)は告知が demo-expiry(区切り 6)で外すと言うのでそこへ回した
- 3 auth-session: フォークの LINE ログインの戻り route(api/auth/line/signin/callback)を bindVerifiedIdentity + establishSession の形に直した(区切り 5 でこの route ごと消える)
- 4 strict-maintenance: 直しなし(フォークは pass の route・cron・段を持たない)
- 5 fork-entry: login-entries.mjs --apply が loginEntries ["google"]・oauthFlow "redirect" を書いた。手順 3-5(フォーク自前の LINE ログインと入口のボタンを上流の LINE の項目と LoginEntries に替える)に製品の判断が要った → 写しでは上流の既定を取った(下の「フォークが決めること」)
- DB の手順: 区切り 1-5 では無し

### フォークが決めること(写しでは上流の既定にした)

- 新しい LINE の人の着地: フォークは /welcome?line_signin / line_new_user へ送っていた。上流の流れは始めの場所か /reactivate へ戻し、新しい人の行き先を差す点が無い(上流 completeLoginMethod.ts:142)→ 写しでは捨てた。残すなら上流への依頼
- sameEmailPolicy: 上流の既定 "guide"(フォークの今の振る舞いは "separate")
- ログインの画面: フォークの写し(UserLogin・Signup・EntrySignupSection)を上流の LoginEntries のボタンと InAppBrowserGuide に替えた(見た目が変わる)
- LINE の管理画面にコールバック URL を足す(写しではできない、本番の前に手で)

### 区切り 5-9 の続き

- 5 fork-entry(写しで上流の既定を取った後): config loginEntries ["google", "line"]・oauthFlow "redirect"・loginMethodWithdrawn "refuse"
  - 消した: api/auth/line/signin/route.ts と callback・ドメイン lineSignIn・authExtras の ThirdPartySignupOptions と OAuth の 3 hook(useOAuthCredentialLogin・useOAuthPopupLogin・useOAuthRedirectLogin)・門の規則 signupOAuth(/signup/oauth を閉じていた、上流の Google の流れが通る)・/welcome の画面(古い LINE の戻りだけが送っていた)
  - 書き直した: login の UserLogin(上流の部品 LoginErrorMessage・UserLoginEmailForm・LoginEntries + フォークのアプリ内ブラウザの案内)、Login / Signup / Entry の Screen と部品(loader の入口を LoginEntries へ)、mypage AccountDetails(パスワードの項目は credentialSummary.selfPasswordChange)、門の規則 lineLogin(LINE の連携の route だけ)
  - 告知どおりでなかった: 上流の InAppBrowserGuide は区切り 9 の時点に無い(先端 2297ae6e6 で入る)→ フォークの案内を残した。verify の grep(thirdPartyProviders)は上流自身の auth/README.md:114 に当たり空にならない
- 6 demo-expiry: フォークの demoUserPrune ドメインと消す task を消した(区切り 2 の残りも済む)。demo.config.ts guestExpiry { enabled: true, days: 7 }(上流の期限の cron が毎日消す)
- 7 eslint-gitignore-optional・8 tools-recovery-note・9 profiles-tool-unknown-keys: きれいに合流、直しなし(7 は本物のフォークで `pnpm live` の配備し直しが要る)
- 区切り 9 の後: typecheck 0・lint error 0(warning 52、触ったファイルには無い)。DB の手順なし

### フォークが決めること(追加)

- LINE_LOGIN_ENABLED は効かなくなる(上流の項目は LINE のチャネルの env が在れば出る)
- 上流の LINE の項目は新しい人の名前を「LINEユーザー」にする(フォークは LINE のプロフィールの名前だった)。残すなら上流への依頼
- ゲストのデモの期限を 7 日にした(写しの仮の値)

### 区切り 10-13

- 10 notice-amend: きれいに合流。告知の notes どおり 01 の告知を取り直した: 直した fork-entry の codemod(--apply)が auth.config の oauthFlow "redirect"(既定と同じ)を外した。skip の印はフォークの変更に当たらない
- 11 freeze: フォーク自前・変えた GET の route 29 を調べ、書く 3 か所のうち 2 を runLossyWrite に
  - message の getThread の既読(告知の手順 4 が名指し)
  - catalog の検索のキャッシュの書き込み(src/domains/catalog/services/server/catalogSearch.ts、/api/catalog/search と /api/guest-room/[slug]/catalog-search)= 告知が名指していない。直さないと厳しい段で検索が落ちる
- 12 provider-sync: vercel.json はフォークの物を戻してから cron を Hobby の形で生成し直した(auth-intent-reconcile・outbox-dispatch が 1 日 1 回)。DB: `pnpm db:push` で auth_intents・outbox_jobs・provider_event_receipts(+ 索引)→ db:push:check 差分なし。送り箱の機能は上流の既定で開く(Firebase の口が要る)
- 13 promotion-consent: 区切り 12 の後、incoming.mjs が示した的 4be51a299 は脇の枝の上(上流の 9af18f62c の子孫でない)→ それを合わせる上流の merge のコミット 48de4380c まで取った(余分に 39f2398b8 = パスワードの変更で送り箱から提供元のセッションを取り消す・72a60904e = 告知の文、区切りの外の確かめは通った)。DB: message_promotion_consents・message_promotion_consent_events(+ 索引)→ 差分なし。messagingPromotionEmail は既定の閉
- 区切り 13 の後: typecheck 0・lint error 0(warning 52 のまま)
- 告知どおりでなかった: promotion-consent の verify の `pnpm ops features` は使い方を出すだけ(一覧は `pnpm ops features list`)

### 連なりの前半(02-4..02-9、合流 1 の点 2660964ea)

- 1 回の合流(631be4f8d)。生成物 7 つのぶつかり(上流を取り作り直し)、modify/delete 2(フォークの /email/verify の画面、生成物 userLineProfileWebhookHandlers.ts)。selfKeep で project.md・vercel.json はフォークの物(cron は hobby で作り直し、provider-event-replay 追加)
- フォークの直し: lineGroupSubmission の 2 つの受け手を connectionEvents の項目へ(line、join / message、recordSubmission に tx)。「この機能は終わりました」の返信は直に呼んで失敗は記録だけ(返信の token は短命で、再生では効かない)
  - 消した: authExtras ドメイン・utils/inAppBrowser.ts(読み手なし)・門の規則 lineLogin.ts / xLogin.ts
  - auth.config: loginMethodWithdrawn → withdrawn: "refuse"(メールの登録にも効く)。login と signup/register の page を上流の _screen へ戻した。signup / entry の部品を SignupEmailForm で組み直した(フォークの迷惑メールの注意と /security-info のリンクは残す)。legal の tradelaw に enactedAt(仮の値)
  - account: AccountDetails / AccountScreen に credentialTexts、EditEmail / EditPassword の画面を auth の部品で
  - cutover: SignupCompleteContent が useSignupComplete を読む(entry=entry は上流の文言)
  - env: LINE_PROVIDER_ID・GOOGLE_OAUTH_CLIENT_ID / SECRET を空で足した
- 検査: フォークのファイルの誤りは 0。typecheck 9・lint 28 の誤りは全部上流のファイル(70ea34fca の素の写しでも同じ、下の上流の不具合)
- フォークが決めること(追加): フォーク自前の全ページのアプリ内ブラウザの帯が消える(上流の帯は既定で閉)/ 登録の規約のチェックのリンクが消える(上流の termsAgreement は文字だけ)/ X の API のつなぎは上流の既定で開く: 本番に X_OAUTH2_* があれば X の連携が動き出す(止めるなら connections.x.api.enabled: false)/ 外部ログインだけの人もパスワードを足せる

## メンテ(写しの手元の DB)

- 実在の利用者のメールはこの記録では伏せた(利用者 A・B)。行は users.id の頭で示す

1. 合流 1: copy-run(2660964ea)→ main(702e1fa14)
2. push 1: 25 文(auth_* の 7 表・legal_terms_consents・users provider_type / provider_uid DROP NOT NULL・provider_event_receipts に attempt_count / last_error・外部キー 7・索引 6)→ db:push:check 差分なし。告知の push 1 の説明に provider_event_receipts の 2 列が無い
3. auth:identity-check(切り替えの前): emailCollisions 2(adminGeneral 1)。直し:
   - 利用者 A のアドレス: 退会の一般 019fd1e8(email、Firebase uid LGZok…)と有効の管理者 019fd402(google.com、同じ uid)と退会の local の管理者 bf8add12
     - 019fd1e8 = `pnpm task user:hard-delete -- --users <id> --reason "…"`(dry-run の後)。告知の書き方 `--user=<id>` では動かない(--users と --reason が必須)。outbox_jobs 0 を確かめた
     - bf8add12 のメール → <A>+withdrawn-bf8add12@<gmail>(SQL)
   - 利用者 B のアドレス: 有効の 2 人 01a106bd(email)と 01a14f7a(google.com)が同じ Firebase uid C3Kvn…(旧 separate の頃の 1 人 2 行)= 告知は「人が決める」。写しでは新しい方のメールを <B>+dup-01a14f7a@<gmail>(SQL)
   - LINE_PROVIDER_ID はフォークに無い(LINE の管理画面にだけある値)→ 写しは仮の値 j99-copy-placeholder(LINE の身元の発行元の字面は本物と違う。LINE のログインはどのみち写しで試せない)
4. auth:switch(--backup-to=スクラッチ、--app-url=http://localhost:3110、守り 1)
   - 1 回目: start で止めた = フォークがメンテの設定を codeValues(setting.config.ts、{ enabled: false })で持つ → 段を上げられない。告知はこれを書いていない。写しでは codeValues から外した(29e8c9b0b)
   - 2 回目: backfill で `value.toISOString is not a function`(status unknown、取引は戻り何も書かれていない、段は戻った)= 上流の不具合: db.execute が timestamp を文字列で返し、埋め戻しがそれを drizzle の timestamp の列へ渡す。local の管理者 bf8add12 の last_failed_login_at が入っていたので当たった(上流の予行は全部 null で当たらない)。写しは asDate で Date にして直した(3a03a7420)→ `pnpm task --resolve <runId> failed`
   - 3 回目: backfill 済み(users 23 読み・身元 21・許可 21・パスワード 2、google 9、line 1)→ check で止めた: heldByOther 2
     - same_provider_uid_row: 01a14f7a(上の mistio の有効の重複)
     - identity_of_other_user: 有効の管理者 019fd402 の user_line_profiles の LINE の id を、退会の LINE の利用者 707463f4 の身元が持つ
     - 写しでは 2 行を SQL で消した(userService の退会・削除は送り箱で Firebase の共有のアカウントを止める・消すおそれ = 生きている Firebase に触るので避けた)= 本番では人が決める
   - **4 回目: succeeded**(runId c82ffa5f-781a-4a13-9a68-b9c83b80396b、310 秒)。backfill(users 21・身元 20 足す・パスワード 2 書き直し、line 1・情報 1)→ check ok → pending 5 件削除 → lower restored
   - 気をつけたこと: 仮の行(pending)5 件の削除が送り箱に auth.deleteAccount 5 件(Firebase の uid)を積んだ。写しの Firebase は本番の project なので、配る前に写しの outbox_jobs から消した(送られていない: status pending・attempts 0 を確かめて消した)。本番ではこれが正しい動き(D91 (e))
   - 切り替えの後の auth:identity-check: ok。users 16・身元 20(firebase 11・google 4・line 3・local 2)・許可 20・パスワード 2・情報 1。/api/health maintenance.active false

## 試しの一覧(写しの開発サーバー http://localhost:3110、Playwright。メールは出ない = リンクの行を既知の値のハッシュで入れた、上流の予行と同じ)

| 試し | 結果 | 中身 |
| --- | --- | --- |
| 自前の管理者のログイン | 通る | agent-admin@example.test(写した身元とパスワードの資格)→ /admin |
| 既存のメールの利用者 | 通る | j99-existing(切り替えの前に作った人、切り替えが作った身元)→ Firebase のログイン → セッション |
| 新規登録 /signup | 通る | リンク → 続ける → 本登録 → 利用者・身元・login の許可・セッション(j99-signup、1d7c648a…) |
| 新規登録 /entry | 一部 | このフォークは /entry を閉じている(signupMode normal、pageEntry 閉)= /signup へ送る。entry の文脈のリンクの行で、ようこその entry の文言が出るのを確かめた(j99-entry、f8025890…) |
| 退会者の戻り | フォークの設定どおり断る | 自分の退会は閉(withdraw: false、/mypage/withdraw 404)。管理者の削除で退会にし、deleted_at を外して自分で退会した形にした → 登録の画面が「退会済みのため利用できません」(403 withdrawn_refused = withdrawn: "refuse")。戻り(user.rejoined)はこのフォークでは起きない |
| 再設定 | 通る | j99-existing: リンク → 新しいパスワード → そのままログイン、ログアウトして新しいパスワードでもう一度 |
| メールの変更 | 通る | j99-signup → j99-changed@example.com → 新しいアドレスで Firebase のログイン |
| メールの無い利用者 | 試せない | このフォークは demoLogin 閉(/api/demo-login 404・デモの利用者 0) |
| 503 の守りが開いた | 通る | local / firebase のログイン・本登録の送信・再設定・リンクの続けるのどれも 503 auth_switch_pending にならない |
| 既存の LINE / X / Google の利用者・LINE の通知・メールが届く | 本番のメンテで | 写しにはその値・管理画面の登録が無い |

- 送り箱: 試しで積まれたのは j99-existing の再設定の auth.revokeSessions(done)だけ。消した行なし
- 試しで見つけたこと(上流の不具合・気になる点):
  - 管理者の削除(deleted_at)の人が同じアドレスで登録し直すと、戻りの案内も断りも出ず新しい人として進む(listActiveByNormalizedEmail が deleted_at の行を飛ばす)。送信まではしていない(2 つ目の users の行・Firebase の「メールが在る」になるかは未確かめ)。このフォークは自分の退会が閉で管理者の削除を退会の代わりにしているので、実際に通る道
  - /signup のメールの欄で Enter を押しても送られない(「メールアドレスで登録」を押すと送る)
  - 断り(403 withdrawn_refused)の時、開発のログに「[authz] 403 denied … 登録表の access … 食い違っていないか」= 権限の設定の誤りに読める文
  - メールの鍵が無い時の文が「確認のメールの送信に失敗しました: unknown」(理由が出ない)

## 合流 2 と push 2

- 連なりの後半: copy-run で 2297ae6e6 まで 1 回の合流(legacy-drop 3e29567cf + 末の 1 コミット)。ぶつかりは生成物 2 つだけ
  - フォークの直し: switches.config.ts の userLineProfile: true を外す(上流が規則を消した)、post の toPublicPost.test.ts の providerUid を外す。ほかの消えた約束(旧列・USER_PROVIDER_TYPES・表・切り替えの task・lib line / x の OAuth の道具・RegistrationMethod・drainSeconds)はフォークに当たり無し
  - 告知の git grep は空、`pnpm check extensions` 通る。typecheck 9・lint 27 の誤りは全部上流と同じファイル
- 合流 2: copy-run → main(6e2c5b7ba)。ぶつかり 1: main の写しの仮の直し(backfill.ts)と上流の削除 → 削除を取った
- push 2: 13 文(user_line_profiles / user_x_profiles の DROP、users_provider_type_uid_idx の DROP、users_email_uq(email、WHERE email IS NOT NULL)、users の 6 列の DROP、enum user_provider_type の DROP)。データ消失の文なので TTY 無しでは止まる → `pnpm db:push -- --force`(写しの手元の DB)→ **db:push:check 差分なし**
  - push の前: 正規化したメールの重なり 0。小文字・前後の空白にそろっていないメール 2 行(一意の索引は email そのままなので止まらない。D73 の正規化の形とはずれる)
- push 2 の後の確かめ: 自前の管理者のログイン(POST /api/auth/local/login 200)、既存のメールの利用者(Firebase の REST で ID トークン → POST /api/auth/firebase/login 200、同じ users.id)。/api/health に guards が無くなった(02-10 で守りが消える)

## 片付け

- 試しで作った Firebase のアカウント(本番の project、メールが j99-*@example.com であることを確かめてから firebase-admin で削除): j99-existing(2rdTTb1p7yXAUzLXOZASdfcuGQp1)・j99-changed(元 j99-signup、1GPDUt3cOxc6ogEHZkoGPpj0z9C2)・j99-entry(D6U9fEQPONRfT8WG0Bsf3gQPd582)。削除の後、project に j99-* のアカウント 0(全 129)
- 試しが Firebase に書いた物はこの 3 つだけ(作成・パスワードの変更・メールの変更・セッションの取り消し)。ほかの利用者のアカウントに触っていない。仮の行の削除が積んだ auth.deleteAccount 5 件は配る前に消した(上)
- 開発サーバー・PostgreSQL を止め、DB の写し(bgs.dump)・切り替えのバックアップ 3 つ・データの場所・写しの clone・PostgreSQL の道具・作業のファイルを消した。Playwright の写し(.playwright-mcp の今日の分)も消した
- フォークのチェックアウト: git status 空・HEAD e7e124317 のまま。フォークの DB は pg_dump の 1 回だけ読んだ

## フォーク(boardgame-site)が自分の /flux とメンテでする事(この写しで分かった物)

- 区切り 1 の前: 告知が選択表の鍵を足す区切りは `pnpm workflow backend-selection fill` を生成の作り直しより先に
- fork-entry: 自前の LINE ログイン・入口のボタン・/welcome・signupOAuth の門を外し、上流の LINE の項目と LoginEntries へ(上の「フォークが決めること」)。LINE の管理画面にコールバック URL を足す
- demo-expiry: 自前の demoUserPrune を消し、guestExpiry を決める
- freeze: catalog の検索のキャッシュの書き込みを runLossyWrite に(告知が名指していない)
- provider-sync / promotion-consent: db:push(上の表)
- 連なり: lineGroupSubmission の受け手を connectionEvents の項目へ、authExtras・lineLogin / xLogin の門を外す、withdrawn: "refuse"、登録・アカウントの画面を上流の部品で
- メンテの前に:
  - setting の codeValues から maintenance を外す(外さないと auth:switch が start で断る)
  - LINE_PROVIDER_ID を入れる(LINE の管理画面の提供者の ID)
  - メールの重なり 2 組の直し: 利用者 A のアドレス の退会の一般を user:hard-delete・退会の管理者のメールを +withdrawn-<id8>
  - 利用者 B のアドレス の有効の 2 人(同じ Firebase uid)は人が決める
  - 有効の管理者 019fd402 の LINE の通知のつながりを、退会の LINE の利用者 707463f4 の身元が持つ = どちらを残すか人が決める
- 上流の埋め戻しの不具合(下の 1)が直るまで、ロックの列に値のある local の管理者(bf8add12)が居ると auth:switch が埋め戻しで落ちる

## 上流の不具合(写しで見つけた物)

1. **auth:switch の埋め戻しが timestamp で落ちる**: src/domains/core/auth/services/server/identity/backfill/backfill.ts:301-302(locked_until / last_failed_login_at)と :427(user_x_profiles.token_expires_at → expires_at)。db.execute(drizzle の postgres-js)は timestamp を文字列で返し、drizzle の timestamp の列が toISOString を呼んで `value.toISOString is not a function`(状態 unknown、取引は戻る)。値のある行が 1 つでもあるフォークは切り替えられない(boardgame-site は local の管理者 1、oripa-do は X の行の token_expires_at が当たりうる)
2. cutover の告知: auth:switch はメンテの設定を codeValues で持つと start で断るのに、手順 4 にその直しが無い
3. cutover の告知: 手順 4d の `pnpm task user:hard-delete -- --user=<id>` は動かない(`--users <id>` と `--reason "…"` が必須)
4. cutover の告知: push 1 の説明に provider_event_receipts の attempt_count / last_error が無い
5. cutover の告知: 仮の行(pending)の削除が Firebase のアカウントの削除を送り箱に積むことが手順に無い(本番では意図どおりだが、DB の写しで流す時は配る前に止める注意が要る: 写しの Firebase が本番の project のまま)
6. 合流地点の typecheck の誤り 9(70ea34fca と先端 2297ae6e6 で同じ):
   - src/domains/core/setting/services/server/settingService.ts の unlockStrictMaintenance の束で tx が unknown(J88、createMaintenanceUnlock の Tx の型引数が推論されない)と maintenanceUnlock.test.ts:41
   - createWithIdentity.ts:68(string | null)、messaging の LINE チャンネル line/index.ts:19(isConfigured が任意)、scripts/workflow/dev-admin/run.ts:43、connections.test.ts:409、identityServices.test.ts:49
7. 合流地点の lint の誤り 27:
   - `@/lib/passwordHash/rule` を 13 ファイルが import(entry/only-entries。lib の入口の名前は . / ./server / ./client / ./node / ./points だけで ./rule は許されない = J73 の作り)
   - サーバーの関数 useKey / useItem / useItemOf が React の hook の規則に当たる(connections/reads.ts:103・removeUse.ts:104,112・connections.test.ts:149-151・userXProfileService.ts:12・xAccount.ts:71)
   - effect の中の setState(auth/hooks/useInAppBrowser.ts:17・useSignupRegistrationForm.ts:97)
   - revokeProviderKey.ts:15 が点の型を ./server から(./points から読む)
   - createSignupUser.ts:145 の監査の action が文字列の字面でない
8. 管理者の削除(deleted_at)の人が同じアドレスで登録し直すと、戻りの案内も断りも無く新しい人として進む(user の listActiveByNormalizedEmail が deleted_at の行を飛ばす)
9. 小さい物:
   - fork-entry の告知: boardgame-site の OAuth を popup と書く(実際は redirect、codemod は正しく redirect を残した)
   - verify の grep が上流自身の行に当たり空にならない(fork-entry の thirdPartyProviders = auth/README.md:114 / auth-session の issueSessionToken / connections ほかの loginMethods・pre-register・/api/auth/line/)
   - promotion-consent の verify `pnpm ops features` は一覧でない(`pnpm ops features list`)
   - freeze の告知: boardgame-site の catalog の検索のキャッシュの書き込みを名指していない
   - /flux の incoming.mjs: 区切り 12 の後の的 4be51a299 が脇の枝の上(合わせの merge 48de4380c が要る)
   - 登録の /signup のメールの欄で Enter が送らない / 断り(403)の開発のログの文が権限の誤りに読める / メールの鍵が無い時の文が「unknown」
   - 上流の termsAgreement が文字だけで、フォークが規約のリンクを付けるには形を写すしかない / LINE の新しい人の名前が「LINEユーザー」固定・新しい人の行き先を差す点が無い(completeLoginMethod.ts:142)= フォークからの依頼の候補

## 写しのコミット(copy-run、写しと一緒に消えた)

- copy-run の first-parent 30(区切りごとの merge + 「flux: <区切り> を取り込む」)、main の 4(合流 1・codeValues を外す・埋め戻しの仮の直し・合流 2)

## 先端での通し(D121、J105)

合流地点の先端 ff6340796(D121: 古い列・表と切り替えの道具を先端に残し、メンテは 1 本)で同じ写しをやり直した。手順は legacy-drop の告知の書き直し(50a0e04a3 → ff6340796)どおり: 先端まで 1 回の取り込み → 本体へ合流(配備の代わり = 写しの開発サーバー)→ 足すだけの db:push 1 回 → auth:switch → 試しの一覧。合流 1 / 2・push 2 は無い。

### 準備(前回と同じ)

- PostgreSQL 18.7(pgdg の deb + liburing2 を `dpkg -x`、127.0.0.1:55432、`-k ''`)。フォークの DB を 1 回だけ `pg_dump --format=custom`(685,800 B = 前回と同じ)→ 手元へ。users 23・public の表 83、古いコードで db:push:check 差分なし(門で飛ばす表 28)
- clone(HEAD e7e124317)、origin を外し upstream = 合流地点。env: DATABASE_URL を手元、LINE_MESSAGING_*・RESEND・SENDGRID・X_API/ACCESS・決済の秘密を空、APP_BASE_URL = http://localhost:3110、LINE_PROVIDER_ID = j105-copy-placeholder
- 古いコードで試しの行: agent-admin@example.test(dev-admin、既存の local の管理者)・j105-existing@example.com(管理画面の一般ユーザー追加、users a77a0216、Firebase のアカウント)

### 取り込み(作業の枝 copy-run)

- 先端の 1 回の合流 4ae298178(フォークの直しも同じ merge のコミット)+ 台帳 4de32fda9(告知 20 件)。incoming は空に。本体へ bb7576b48(ぶつかり無し)+ 63b91c8d8(setting の codeValues から maintenance を外す、告知 5e)
- ぶつかり 10: project.md = フォークの物 / intake.txt = 両方 / 生成物 = 上流を取り作り直し / 上流が消しフォークが変えた email/verify/page.tsx(フォークの _components も、引退した hook を読む)と生成物 userLineProfileWebhookHandlers.ts = 消す。vercel.json はフォークの物を戻し cron を hobby の形で生成し直し。選択表の auth は合流で入った(fill は要らなかった)
- フォークの直しは前回の一覧と同じ(lineGroupSubmission の受け手を connectionEvents の項目 groupJoinLog / groupMessage へ、自前の LINE ログイン・lineSignIn・authExtras・demoUserPrune・/welcome・lineLogin / xLogin / signupOAuth の規則・utils/inAppBrowser.ts を外す、login / signup/register を上流の _screen へ、signup / entry を SignupEmailForm + LoginEntries で、useSignupComplete、アカウントの画面を credentialSummary と auth の部品で、loginEntries ["google","line"]・withdrawn "refuse"、guestExpiry 7 日、tradelaw enactedAt、freeze の 2 か所を runLossyWrite)
  - 前回と違う所: switches の userLineProfile はそのまま(先端に規則が在る、D121)。フォーク自前の setting の maintenance.allowedPaths の上書きを外した(引退した /signup/email-sent・/signup/verify を持ち /auth/continue が無い)
- 検査(1 回): typecheck 0・lint error 0(warning 55、フォークが変えたファイルには無い)・`pnpm check extensions` 通る・ownership 合格・fork-entry の verify の grep 空
  - 前回の typecheck 9・lint 27 の上流の誤りは先端で 0

### メンテ(写しの手元の DB)

1. 告知 5d(メンテの前の確かめと直し)を push の前の DB で流した → 動かない
   - `pnpm task auth:identity-check` = `Failed query`(auth_identities がまだ無い)。しかも失敗が status unknown で止める鍵 `migration:20261203-151500-tables-backfill:auth:identity-check` を握り、次の実行を断る → `pnpm task --resolve <runId> failed` が要った
   - `pnpm task user:hard-delete -- --users … --reason …` も auth_identities を読んで落ちる(dry-run は通る)
   - push は users_email_uq を作るので重なりがあると止まる。push の前に打てる手はメールの書き換え(SQL)だけ
2. 写しの直し(push の前、SQL): 利用者 A のアドレスの 2 行(退会・論理削除の一般 019fd1e8、退会の local の管理者 bf8add12)→ `+withdrawn-<id8>`、利用者 B の有効の重複 01a14f7a → `+dup-01a14f7a`(人が決める行、写しの仮)。重なり 0
3. **db:push 1 回: 39 文、DROP の文は無い**(DROP NOT NULL の 2 文だけ = users provider_type / provider_uid の制約を緩める、データは消えない)
   - CREATE TABLE 13: auth_identities・auth_intents・auth_password_credentials・auth_provider_infos・auth_provider_keys・auth_registration_tickets・auth_use_grants・auth_verification_links・legal_terms_consents・message_promotion_consents・message_promotion_consent_events・outbox_jobs・provider_event_receipts(attempt_count / last_error 込み)
   - 外部キー 8・索引 16(users_email_uq を含む)→ **db:push:check 差分なし**(門で飛ばす表 27)
   - push の後の identity-check: 埋め戻し前の不足だけ(missingIdentity 23 ほか)、heldByOther 0・重なり 0
4. 配備の代わり: 先端の本体で開発サーバー、/api/health guards.authSwitch 1・maintenance.active false(codeValues を外した後は DB の値 = 閉)
5. auth:switch 1 回目(29e55d7a): start・上げる・310 秒待つ・バックアップ(29,837 B)・埋め戻し(users 24 読み・身元 21・許可 21・パスワード 2、google 9)→ check で止まった(段は戻った、埋め戻しの行は残る)
   - heldByOther 3: 01a14f7a(B の同じ Firebase uid)/ 有効の管理者 019fd402 の Firebase uid を名前を変えた退会の 019fd1e8 が持つ / 019fd402 の LINE の id を退会の LINE の利用者 707463f4 が持つ。missingLine 1
   - 前回は 2 件: 019fd1e8 は切り替えの前に hard-delete できたが、今回は push の前で道具が動かず名前だけ変えた → 埋め戻しがこの行にも Firebase の身元を作った
6. 直し: `user:hard-delete` で 019fd1e8・707463f4(退会者)→ **送り箱に auth.deleteAccount(accountId = 有効の管理者 019fd402 の Firebase uid)が積まれた**。押し(kickOutbox)は要求の外で配らず保留(pending・試行 0)、写しの cron は動かないので配る前に消した。本番なら次の outbox-dispatch が生きた管理者の Firebase のアカウントを消す。01a14f7a は人が決める行なので写しだけ SQL で消した(送り箱を通さない)
7. **auth:switch 2 回目: succeeded**(runId 7a388823-80e1-46f7-bae4-a813751076b3、310,679 ms): バックアップ 32,849 B・埋め戻し(users 21 読み・身元 20・許可 1・書き直し 2、line 1 身元 + 許可 + 情報 1、custom 1 飛ばす)・check ok・仮の行 5 件削除・**保存済みのメールの正規化 14 読み・2 書き直し**・段を戻した
   - 仮の行の削除が積んだ auth.deleteAccount 5 件(本番の Firebase の uid)は配る前に消した(pending・試行 0)
   - 後の identity-check: 全部 0。身元 20(firebase 11・google 4・line 3・local 2)・許可 login 19 / notify 1・パスワード 2・users 16(有効 14・退会 2)・正規化していないメール 0・送り箱 0(= 前回の終わりと同じ形)

### 試しの一覧(写しの開発サーバー http://localhost:3110。リンクの行は既知の値のハッシュで入れた、reCAPTCHA の鍵は写しで空)

- 画面: ブラウザをつなぐと開発サーバーが Fast Refresh の作り直しとページの読み直しを繰り返し(「Compiled in 2ms」→ 同じ GET が毎秒)、操作が「Execution context was destroyed」で止まる。書き換わるファイルは .next/dev/logs/next-development.log だけ、立ち上げ直しても再発(原因は未解明、前回は起きていない)→ 試しは API で通した(画面はこの API を呼ぶだけ)

| 試し | 結果 | 中身 |
| --- | --- | --- |
| 自前の管理者のログイン | 通る | POST /api/auth/local/login 200(写した身元と資格)→ /admin 200 |
| 既存のメールの利用者 | 通る | j105-existing: Firebase の REST の ID トークン → POST /api/auth/firebase/login 200、同じ users.id |
| 新規登録 | 通る | リンク → 続ける 200 → 券 → 本登録の送信 200(j105-signup、7d873a28、Firebase の身元 + login の許可) |
| /entry | 一部 | このフォークは閉(307 → /signup)。entry の文脈のリンク → 券の entry "entry" → 送信 200(j105-entry、c4fe4187) |
| 退会者 | 断る(写しの形) | 退会・論理削除の管理者 bf8add12 のアドレス: 続ける = 409 already_registered(means none)。リンクを送る時は `+withdrawn-` の付いた gmail が使い捨てと判定され、黙って sent(下の所見) |
| 再設定 | 通る | j105-existing: POST /api/auth/password/reset 200 → 新しいパスワードで Firebase のログイン 200、古いパスワードは INVALID_LOGIN_CREDENTIALS |
| メールの変更 | 通る | j105-signup → j105-changed: POST /api/auth/links/email-change 200 → 新しいアドレスでログイン 200(同じ users.id) |
| 管理者の削除の人のアドレス(T102) | 通る | j105-entry を管理画面の削除(論理削除)→ 送る = 200 registered・means none(大文字のアドレスでも)/ 続ける = 409 already_registered(means none)/ ほかの人のメールの変更 = 409 email_taken。案内の文は先端の registeredNone「このメールアドレスは使われています。お心当たりが無い場合はお問い合わせください。」(画面は上の理由で見ていない) |
| 503 の守り | 開いた | どの試しも 503 auth_switch_pending にならない |
| メールの無い利用者・LINE / X / Google の利用者・LINE の通知・メールが届く | 本番のメンテで | demoLogin 閉・写しに値と管理画面の登録が無い |

- 送り箱: 試しで積まれたのは j105-entry の削除の auth.revokeSessions(done)だけ

### 片付け

- 試しの Firebase のアカウント 3 つ(j105-existing・j105-changed・j105-entry、メールを確かめてから削除)→ project の j105-* 0(全 129)。仮の行・hard-delete が積んだ削除 6 件は配る前に消した = ほかの利用者のアカウントに触っていない
- 開発サーバー・PostgreSQL を止め、DB の写し・バックアップ 2 つ・データ・clone・道具・Playwright の記録を消した。フォークのチェックアウトは git status 空・HEAD e7e124317 のまま、フォークの DB は pg_dump の 1 回だけ読んだ

### 前回からの違い

- 合流 2 回 + push 2 回 → 合流 1 回 + 足すだけの push 1 回(DROP の文なし)。切り替えは前回 4 回目、今回 2 回目で成功
- 上流の埋め戻しの timestamp の不具合(前回の 1)は直っている: ロックの列に値のある local の管理者が居ても埋め戻しが通った。写しの仮の直しは要らない
- 告知の hard-delete の書き方(前回の 3)・push の説明の provider_event_receipts(4)・送り箱の注意(5)・codeValues(2)・`@/lib/task/node`(Q2)は告知に入っている
- 新しく: 保存済みのメールの正規化の段(2 行)、typecheck / lint の上流の誤り 0

### 所見(先端の告知と上流)

1. **legacy-drop 5d の順が push の前の DB で動かない**: 確かめ(auth:identity-check)も直し(user:hard-delete)も auth の表を読むので push(6b)の後でしか動かず、6b は重なりがあると users_email_uq で止まる。push の前に打てるのはメールの書き換え(SQL)だけ。本番の順は「メールの書き換えで重なり 0 → push → identity-check → hard-delete → switch」か、確かめを push の後に置く書き方が要る(.notices/20261204-040000-legacy-drop.md 5d・6b)
2. **退会の重複を埋め戻しの後に hard-delete すると、生きた人の提供元のアカウントの削除が積まれる**: 同じ Firebase uid を持つ退会の行に埋め戻しが身元を作り、hardDeleting の項目(src/domains/core/auth/plugs/userLifecycle/providerAccount.ts:19-26)がその uid の auth.deleteAccount を積む → 次の outbox-dispatch で生きた管理者のアカウントが消える。hard-delete は切り替えの前、または uid を共有する時は provider の削除を積まない守りが要る
3. 失敗した identity-check(Failed query)が status unknown のまま止める鍵を握り、打ち直しを断る(`pnpm task --resolve <runId> failed` が要る)。告知・runbook に無い
4. 告知 5d の書き換えの形 `<local>+withdrawn-<id8>@<domain>` は spamGuard が使い捨てと判定する(gmail の + 付き)→ その人がリンクを頼むと黙って sent になり、戻りの案内・断りが出ない
5. legacy-drop の verify の grep `localPassword:` は上流自身の src/domains/core/user/entities/user/drizzle.ts:24(D121 で残す列)に当たり空にならない
6. 生成の作り直し `pnpm generate extensions` の失敗の文が理由を出さない(scripts/structure/extensions/select.mjs:127 が stderr の末 2 行だけ)。原因はフォークが消した規則を名指す古い生成物 featureGate/extensions/rules.ts、もう一度で通る
7. 自前の setting の maintenance.allowedPaths を持つフォークに /auth/continue を足す案内が無い(signup-flow / legacy-drop)→ 普段のメンテ中にリンクの『続ける』が止まる
8. flux の SKILL.md:433 が先端の ledger.mjs を `git show` で取り出して走らせるが、相対の import で落ちる(ERR_MODULE_NOT_FOUND)→ 合流の後に木の中の物を使った
9. 本登録の送信の応答の user に古い列(providerType / providerUid / localPassword / failedLoginCount / lockedUntil …)が載る(値は null と 0、src/app/api/auth/signup/submit/route.ts の応答 = createSignupUser の行そのまま)
10. 写しの開発サーバーがブラウザをつなぐと読み直しを繰り返す(上の試しの一覧)。原因未解明
