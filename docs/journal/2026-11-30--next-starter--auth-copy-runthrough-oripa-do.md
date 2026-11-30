# 2026-11-30 認証の口の区切り 6 つを oripa-do の写しで /flux した記録

> owner: next-starter

## 何をしたか

- 指令 18(council 20261111-131531-backend-auth、build b1)の DONE_WHEN d1-d6 と AMENDMENT 1 のための通し: 合流地点 build/20261111-131531-backend-auth.1 の 6 区切り(auth-port・user-lifecycle・auth-session・strict-maintenance・fork-entry・demo-expiry)を、oripa-do の写しで /flux の手順どおり 1 区間ずつ取り込んだ
- 本物の oripa-do・その DB・env には触れていない(写しは scratch に作り、終わりに消した)。アプリは起動していない(AMENDMENT 1、ボスの決定)

## 準備

- 置き場: `/home/yokouchi/.team/_guild/20261129-125117/scratch/oripa-do/`(どの repo の外)
- 写しの上流(scratch upstream): 合流地点 1a0af43ca を `git clone --no-local` し、本家 main a7ccf04e3(fork が取り込み済み)を取り込んだ
  - 最初は `git merge` で取り込んだ → incoming.mjs が区間 1 を `offLine`(脇の commit)とし、/flux は 5a で止まる形になった。区切りの点がどれも a7ccf04e3 を含まないため
  - /sluice の出荷は CATCH UP(`pnpm workflow notices catchUp --onto=<main>`、線を main の上に積み直す)なので、それで作り直した → 区切りの点が a7ccf04e3 の子孫になり、6 区間とも本線の上(5539bd7a5)
  - catchUp のぶつかり: `scripts/structure/extensions/intakeFromDeclarations.test.mjs`(main の userProfile の行 + build の couponIssuerGrant の行、build が消した onDemoUserCreated の行は落とす)・`src/domains/core/setting/README.md`(build の `level` + main の移行の置き場)・build の中の合流 4e309cf9c(元の合流の版をそのまま)
- 写し: `git clone --no-local /home/yokouchi/projects/oripa-do`(HEAD 27465ff99)、origin と upstream の push 先を `no-push`、remote `upstream` = scratch upstream、`pnpm install`(env は写さない)
- /flux: 写しの `.claude/skills/flux/SKILL.md` を読んで手で進めた(上流の版と同じ。この作業場の skill の一覧に flux が無いため呼び出せない)。oripa-do は tier middle なので区間ごとに中継の判定もした。push の先は無いので push だけ飛ばし、PRE-PUSH CHECKS は区間ごとに流した
- incoming.mjs の区間: 1 auth-port 5e36d752a / 2 user-lifecycle 1972c4dda / 3 auth-session a0afbcde3 / 4 strict-maintenance 94a5cdcdb / 5 fork-entry def610ec6 / 6 demo-expiry 5539bd7a5

## 区間ごと

### 1. auth-port(5e36d752a)

- merge: ぶつかり 1 件 `backend-selection.json`(型 5 self、fork の版)。selfKeep・区間の作り直し・区間外の検査(0 件)を通して merge の commit
- 作り直しの extensions は `auth` の鍵が無いので止まる → 必須 1 の `backend-selection fill` で `"auth": "firebase"` が入り、`generate extensions`・`district-map` は変わりなし
- 必須 3-8: fork の物は 0 件(3 = 上流のファイルだけで merge で揃う、4・6・8 = 0、7 = fork の自前のログインは無い)。5 の grep は上流の OAuth のデモ画面(`src/app/(user)/demo/google-popup`・`google-redirect`)だけに当たる(残す物)
- 中継の判定: なし(P = main の最後の notice の点 a7ccf04e3。incoming.mjs は最初の notice の P を出さず `forkPoint` だけを出すので、それを使うと fork の全履歴が重なりとして出た)
- 検査: verify のテスト(authBackend・auth・phoneVerification)94 件 通る・eslint 通る・所有の検査 0
  - typecheck 落ちる: `src/domains/core/auth/services/server/localLogin.ts:56` TS2345(`getRoleCategory` は `RoleCategory | undefined` を返し、`readonly RoleCategory[]` の `includes` に渡せない)。合流地点の先端 1a0af43ca でも同じ行 = 上流の誤り
  - `pnpm check --phase=ship` 落ちる 3 件: cycles(新しい値の輪 auth `authPort` → `credentialStore` → `sessionInvalidation` → user `userService` → wrappers `bulkChangeStatus`・`changeStatus`・`update` → auth)・notices(oripa-do 自身の `.notices/20261130-095338-relay-cc-leave-hotfix-2.md`、取り込み前の HEAD でも落ちる)・domain-tables(core userProfile の `entity.json` の `maxLength`、取り込み前の HEAD でも落ちる)
  - 新しく落ちたのは輪と型の 2 件で、どちらも上流のファイル(fork の手では直さない)

### 2. user-lifecycle(1972c4dda)

- merge: ぶつかり 3 件。表のとおり: `onDemoUserCreated.ts`(上流が消した 1 行スイッチ)と `src/domains/core/user/extensions/userCleanupHandlers.ts`(上流が消した生成物)は `git rm`、`src/registry/district-map.jsonl` は上流の版 → 作り直し。区間外 0 件
- 作り直しの extensions は fork の 2 件で止まる(必須 2・3 の対象: `userItem/plugs/userCleanupHandlers`、孤立した `onDemoUserCreated.replace.ts`)
- fork の書き換え(notice の外の判断を含む):
  - 必須 2: `src/domains/userItem/plugs/userCleanupHandlers/userItemPendingConvert.ts` → `plugs/userLifecycle/`(`cleanup.tx`、required false)
  - 必須 3: 初期コイン 15000 の `core/demo/.../onDemoUserCreated.replace.ts` → 項目 `src/domains/userHub/plugs/userLifecycle/demoInitialCoin.ts`(`created.tx`、`via === "demo"` だけ、作成の TX の中・tx 付きの `walletService.adjustBalance`)。**置き場は notice に無い**: 元の .replace が上流の core/demo の中にあり、oripa-do にデモの持ち主のドメインが無いので userHub に置いた(oripa-do が決め直してよい)
  - 必須 8 (a): user_metrics のトリガーの置き換え `src/domains/userMetrics/plugs/userLifecycle/userMetrics.ts` + `services/server/userLifecycleSync.ts`(created = トリガーと同じ列でゼロ値の行を ON CONFLICT DO NOTHING、required / attributesChanged = 名前・メール・電話・ロールを直す)。status の写しは今までどおり cron
  - 必須 8 (c)(d)(デプロイ・トリガーと関数を落とす task)は DB の作業なので**していない**(台帳の notes に書いた)。`userCreateTrigger.ts` と task `userMetrics:trigger-apply` は落とす task と一緒に消す物として残した
  - 必須 4-7: fork の物は 0 件(当たりは上流のファイルとコメントだけ)
- 中継: 要る(① 生成した userLifecycle の一覧・district-map、② fork の項目のファイル)→ 中継の notice `.notices/20261130-163500-relay-user-lifecycle.md` を下書き(covers: user-lifecycle、pandora 向け。`pnpm check notices` は新しい notice で落ちない)
- こちらの誤り: `git mv` の後に書き換えた `userItemPendingConvert.ts` を add し直さず、区間の commit に旧い中身が入った → 区間 3 の区間外の検査で見つけ、区間 2 の追加の commit 5cdc6af63 で直した(区間 3 の merge は一度 abort してやり直した)
- 検査: 所有の検査 0・eslint 通る
  - verify のテスト 224 件中 1 件落ちる: `src/domains/core/user/services/server/registration/createFromProvider.test.ts`「新規: active・email null…」= 呼び出しの順の検め に `select` が 1 つ多い。oripa-do の `created` の項目(userMetrics)が users を読むため。上流のテストが生成した userLifecycle の一覧をそのまま走らせるので、fork が `created` の項目を足すと上流のテストが落ちる
  - typecheck: 区間 1 の `localLogin.ts` に加え `src/domains/core/user/services/server/lifecycle/runLifecycleItems.ts` 30・39・48 行 TS2345(上流のファイル)
  - ship: 輪が広がる(auth の userLifecycle の項目 → 生成した一覧 `user/extensions/userLifecycle.ts` → user の作り手・書き手 → auth)。notices・domain-tables は区間 1 と同じ(取り込み前から)

### 3. auth-session(a0afbcde3)

- merge: ぶつかり 0、区間外 0、作り直しで変わる物なし
- 必須 1-5: fork の物は 0 件(`refreshSessionCookie` の当たり `src/app/api/account-lifecycle/reactivate/route.ts` は上流のファイルで、merge で揃う)
- verify の `git grep -n "issueSessionToken" -- src` は notice が挙げる 3 本のほかに `establishSession.test.ts`・auth の `README.md`・`API.md` も出す(notice の文の誤り、所見に直し方)
- 中継: なし
- 検査: verify のテスト 106 件 通る・eslint・所有の検査 0。typecheck と ship の落ちは区間 1・2 と同じ物だけ(合流地点の 11 件の内)

### 4. strict-maintenance(94a5cdcdb)

- merge: ぶつかり 0、区間外 0
- 必須 1: fork の物は 0 件。ただし notice の grep `isActive:` は oripa-do で無関係な部品の props・型 30 か所ほどに当たる(雑音。所見に絞った式)
- 必須 2: fork の "pass" は notice の挙げる 3 つと一致
  - `src/app/api/direct-sale/purchase/callback/route.ts`(決済の戻り)→ `"always"`(notice の案内どおり)
  - `src/app/api/internal/raid/[machineId]/distribute-rewards/route.ts`・cron `src/app/api/cron/coin-balance-daily-snapshot/task.ts` → `"pass"` のまま(凍結の間も要るかは oripa-do の業務の判断。写しでは決めず、台帳の notes に記録)
- verify の `maintenance: "always"` の一覧: 上流の決済の 5 本 + oripa-do の決済の戻り 1 本
- 中継: 要る(② oripa-do の自前の route)→ `.notices/20261130-164500-relay-strict-maintenance.md` を下書き
- 検査: verify のテスト 74 件 通る・eslint・所有の検査 0。typecheck・ship は合流地点の物だけ

### 5. fork-entry(def610ec6)

- merge: ぶつかり 1 件 `src/registry/district-map.jsonl`(生成物、上流の版 → 作り直し)。区間外 0
- 必須 1: `login-entries.mjs` は「することなし(移し済み)」(oripa-do は thirdPartyProviders を書いていない)
- 必須 3: **notice が名指す口が上流に無い**。シミュレーターの行(`src/app/api/admin/gacha-machine/simulator-users/route.ts`、local + `simulator:<uuid>`、メールもハッシュも無し)を「user の公開の身元の無い create」で作れと言うが、公開の `userService.create` はメールとパスワード(`CreateUserInput` の email・localPassword は必須)を取る管理画面の作成で、合わない。`seedCreate` はデモ(custom)だけ、`createGuestDemoUser` は引数なし
  - 本物の /flux なら止まる所(STOP CONDITIONS: notice の手順が現実と合わない)。写しでは、消えた `createFromProvider` の移った先 `userService.createIdentityUser` を同じ引数で呼ぶ仮の書き換えにし、台帳の notes に `open: … | order:` として残した(createIdentityUser は auth の createWithIdentity だけが呼ぶ決まりなので、決まりの外)
- 必須 4: fork の画面に providerType の分岐・AccountDetails・UserLogin・Signup の自前の Screen は無い(当たりは上流の既定の Screen だけで、merge で揃う)
- 必須 5・6: oripa-do に当たらない
- verify の grep: 空(.md を除く)
- 中継: 要る(① district-map 37、② simulator-users の route、③ 必須 3 の逸脱)→ `.notices/20261130-165500-relay-fork-entry.md` を下書き
- 検査で見つけた fork の追従(**notice に無い**): oripa-do の自前の `/entry` の Screen `src/app/(marketing)/entry/_components/EntryScreen.tsx` が `EntrySignupSection` を引数なしで描いていて typecheck が落ちた(TS2741 loginEntries)→ 上流の loader の `loginEntries` を渡す追加の commit 1f64c75d4
- 検査: 所有の検査 0
  - verify のテスト 296 件中 3 件落ちる: `localLogin.firebase.test.ts` の 2 件(合流地点のクローンでも同じに落ちる: テストの `@/domains/core/user/constants` の差し替えが `getRoleCategory` だけで、読み込まれる `auth/constants/registration.ts` の `isRoleEnabled` が undefined)・`createIdentityUser.test.ts` の 1 件(区間 2 と同じ: fork の created の項目)
  - eslint: `src/domains/core/auth/config.ts:8` config-overrides/config-imports(`@/domains/core/user/constants` を値で読む。合流地点でも同じ)

### 6. demo-expiry(5539bd7a5)

- merge: ぶつかり 1 件 `src/domains/core/user/extensions/userLifecycle.ts`(生成物 → 上流の版、作り直しで oripa-do の 3 項目が入る)。区間外 0
- 必須 1-3: fork の物は 0 件(自前のデモの掃除なし・`demo.config.ts` は空の上書き・`shopDialog` の `resetDebugState` は milestone / counter を消すが hardDelete とは無関係のデバッグの初期化)
- 中継: 要る(① 生成した一覧の重なりだけ)→ `.notices/20261130-170500-relay-demo-expiry.md`
- 検査: verify のテスト 81 件 通る・所有の検査 0。typecheck は合流地点の先端と**同じ 11 件**(写しの fork の物は 0)。eslint は区間 5 と同じ上流の 1 件。ship は cycles(上流の輪)・notices・domain-tables(どちらも取り込み前から)
- 6 区間のあと `git rev-list --count HEAD..upstream` = 0
## ログイン(AMENDMENT 1)

- アプリは起動していない(方法 a、ボスの決定)。env も写していない。ログインの道は読んだコードと写しのテストで見た
- Firebase(メールとパスワード・メールリンク・外部 OAuth): oripa-do に自前の道は無く、上流の既定の画面・hook(口 authClient 経由)をそのまま使う。写しで通ったテスト: `src/lib/authBackend/contract.test.ts`・`clientContract.test.ts`(local と偽の SDK の firebase)、`auth/services/server/session/*`・`identity/*`・`firebaseSession.lastAuth.test.ts`(区間 1・3・5 の verify)
- 管理者(自前のパスワード、local): oripa-do は `ownPasswordRoleCategories` を変えていない(既定 admin)・自前のログインの道も無い。上流の `localLogin.ts` は typecheck が落ち(上流の誤り)、`localLogin.firebase.test.ts` は合流地点でも落ちる → **管理者のログインは写しのテストでは確かめられていない**
- デモ: oripa-do の初期コインは created の項目(via demo)になった。上流のデモのログインの道は変えていない。写しで通ったテスト: `demo/services/server/guestExpiry.test.ts`・`demo/plugs/proxyHandlers/demoMode.test.mts`(区間 6)。初期コインの項目そのもののテストは無い
- LINE: oripa-do は使っていない(loginEntries 空)

## 上流への所見

合流地点の検査(最後の /sluice で落ちる物。写しの都合ではなく、合流地点 1a0af43ca のクローンで同じに落ちた):
- typecheck 11 件: `localLogin.ts:56`・`runLifecycleItems.ts:30,39,48`・テスト 7 件(`dailyActivities`・`milestones`・`counters` の `.test.ts:28` = 基本の出来事に `via`、`completeLoginMethod.test.ts:98`、`token.test.ts:86,89` = `carried`、`codeValues.test.ts:22` = `level`)
- 値の import の輪: auth の userLifecycle / userProviderAccount の項目 → authPort・credentialStore・identity → 生成した `user/extensions/userLifecycle.ts` → user の作り手・書き手 → auth
- eslint: `src/domains/core/auth/config.ts:8` が `@/domains/core/user/constants` を値で読む(config-imports)
- テスト: `localLogin.firebase.test.ts:52` の差し替えに `isRoleEnabled` が無い / `createFromProvider.test.ts`(区間 2 の時点)・`createIdentityUser.test.ts` が生成した userLifecycle の一覧をそのまま走らせ、fork の created の項目で呼び出しの順の検めが落ちる
- main への積み直し(CATCH UP)でぶつかる 2 本: `scripts/structure/extensions/intakeFromDeclarations.test.mjs`・`src/domains/core/setting/README.md`

notice の文(直し方は竣工報告の findings):
- auth-port 5 の grep が上流の OAuth のデモ画面に当たる
- user-lifecycle 3 が項目の置き場を言わない(元の .replace は core/demo の中)
- auth-session の verify の grep が notice の挙げる 3 本より多く出す
- strict-maintenance 1 の `isActive:` が雑音
- fork-entry 3 の「身元の無い公開の create」が無い(止まる所)
- fork-entry 4 が `EntrySignupSection`(/entry の fork の Screen)を挙げない

道具:
- 中継の判定で、最初の notice の P(前の notice の点)を incoming.mjs が出さない(`forkPoint` を使うと fork の全履歴が重なる)
- relay-check が生成した一覧(`user/extensions/userLifecycle.ts`)の重なりを ① に数える(区間 6 は生成物の重なりだけで中継が要る判定)

## 終わりの確かめ

- oripa-do の前: `git status --short` 空、HEAD 27465ff99
- oripa-do の後: `git status --short` 空、HEAD 27465ff99(変わりなし)。worktree の一覧に写しの物は無い。DB・env には触れていない
- 写し・scratch upstream・合流地点のクローンは `/home/yokouchi/.team/_guild/20261129-125117/scratch/oripa-do` ごと消した(写しの commit と中継の notice の下書きもそこで消えた: 中継の notice の文は区間ごとの節の要点だけが残る)
