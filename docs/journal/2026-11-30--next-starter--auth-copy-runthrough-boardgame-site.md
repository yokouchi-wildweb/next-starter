# 2026-11-30 backend-auth の 6 区切りの写しの通し(boardgame-site)

> owner: next-starter

注文 18(評議会 20261111-131531-backend-auth、計画書 01 の S8、DONE_WHEN d1〜d6 + AMENDMENT 1)の boardgame-site 側の記録。boardgame-site の使い捨ての写しで、/flux に 6 つの区切りを 1 つずつ取り込ませ、notice の required_actions とフォークのコードの書き換えを写しの中だけで行った。検査は /flux の区間の検査(PRE-PUSH CHECKS)を区間ごとに回した。env のファイルは写していない。アプリは起動していない。db:push もしていない。push もしていない。

## 前提と準備(d1)

- 本物のフォーク(前): `/home/yokouchi/projects/boardgame-site` の `git status --short` は空、HEAD は `e7e124317`(2026-11-30T07:20Z)
  - repo_id `boardlist`。台帳の最後の行は `20261130-022619-domain-migrations-removal`(upstream `a7ccf04e3`)= main に追いついた状態
- 置き場: guild の scratch(`~/.team/_guild/20261129-125117/scratch/boardgame-site/`、どのリポの外)。終わりに丸ごと消した
- 試しの上流(merge の形、注文の文どおり)
  - 合流地点 `build/20261111-131531-backend-auth.1` を `git clone --no-local` した(`1a0af43ca`)
  - GitHub の main `a7ccf04e3` を fetch して merge した
  - 2 つのファイルがぶつかった。解き方は下の「上流の merge のぶつかり」
  - 結果は `7f4565ae7`
- merge の形では /flux が区間 1 で止まる(下の「上流の形」)。そこで、出荷の形の上流を別に作った
  - 合流地点を clone し、`node scripts/workflow/notices/catchUp.mjs --onto=<main a7ccf04e3>` で main の上に組み直した(/sluice の CATCH UP と同じ道具)
  - 結果は `ed17402a9`
  - 木は merge の形 `7f4565ae7` と同じ(`git diff` が空)。中身は同じで、履歴の形だけが違う
- 写し
  - boardgame-site を `git clone --no-local` した
  - `git remote set-url --push origin no-push`(push 先を無効に)
  - remote `upstream` = 組み直した上流の道(push も no-push)。`git ls-remote --symref upstream HEAD` は `refs/heads/build/20261111-131531-backend-auth.1` を返した
  - `pnpm install --offline --frozen-lockfile` は 3.5 秒で済んだ
  - `.env*` は `.env.example` だけ(写していない)
- incoming.mjs(上流の先端の版)の結果
  - 6 区間: auth-port `29f9d4b76` / user-lifecycle `d14f87b9b` / auth-session `00a9214a0` / strict-maintenance `301edec54` / fork-entry `0e81682a2` / demo-expiry `ed17402a9`
  - 脇の commit(offLine)は無く、末尾の区間も無かった。warnings は空、owner_by は name
- 区間の進め方
  - /flux の FULL FLOW の手順 5〜7 を区間ごとに踏んだ: merge → selfKeep → 段の作り直し → 区間の外の確かめ → merge の commit → required_actions と書き換え → 台帳の行(先端の ledger.mjs)→ commit → PRE-PUSH CHECKS + 所有の検査
  - 先端の道具は `.flux/tip/<sha>` に展開して使った
  - push は無効にしたので、どの区間でも push していない
  - 区間ごとの承認は、この注文の承認(go J42)で代えた

### 上流の形: merge の形だと区間 1 が「脇の commit」になる

- merge の形の上流で incoming.mjs を走らせると、区間 1(auth-port、`1dd7b284a`)が `offLine: true` になった
- 理由
  - boardgame-site は main `a7ccf04e3` まで取り込んでいるので、上流との merge-base は `a7ccf04e3` になる
  - 合流地点の区切りの commit は、どれも `a7ccf04e3` の子孫ではない
- /flux の手順 5a(脇の commit の確かめ)はここで止まる
- 出荷では /sluice の catchUp が線を main の上に組み直す。組み直した上流では 6 区間とも本線にあり、止まらなかった
- 先端の木は同じなので、以下の結果は「この回が出荷される形」での通し

### 上流の merge のぶつかり(main `a7ccf04e3` と合流地点)

merge でも組み直しでもぶつかったファイルと、その解き方。

- `scripts/structure/extensions/intakeFromDeclarations.test.mjs`
  - main 側: userProfile の登録の行(コメント `// ロールごとのプロフィールの登録(D376)…` と entity.override.ts / entity.json / drizzle.ts / userProfileBase.ts / userProfileService.ts の 5 行)を足し、onDemoUserCreated の 3 行を残していた
  - 合流地点側: onDemoUserCreated の 3 行を couponIssuerGrant の programConfig の 3 行(`.ts` edit / `.replace.ts` add / `.default.ts` null)に替えていた
  - 解き方: main の userProfile の 6 行 + 合流地点の programConfig の 3 行。onDemoUserCreated の行は残さない(合流地点が廃した)
  - 組み直しでは commit `2fa69dc56`(onDemoUserCreated を廃す)で同じ形にぶつかった
- `src/domains/core/setting/README.md`(181 行目あたり)
  - 解き方: 合流地点の例の行(`{ enabled, startAt, endAt, level }` と `level` の説明)+ main の移す task の置き場の行(`src/domains/<ドメイン>/scripts/migrations/`、core/scripts.md migrations)
  - 組み直しでは commit `c0577ee0d`(メンテに段)でぶつかった
- 組み直しだけで起きたぶつかり
  - 合流地点の merge `4e309cf9c`(J36 の戻し)の `src/lib/authBackend/README.md` と `src/lib/authBackend/loginMethods/types.ts`
  - 元の merge の結果をそのまま取った(main はこのフォルダに触れていない)
- rerere は scratch の中だけの記憶で、出荷の catchUp には渡らない

## 区間ごとの結果(d2・d3)

区間ごとの台帳の行は `.notices/applied/boardlist.md` に、merge の commit と台帳の commit の 2 つで積んだ。検査の結果は区間ごとに次の順で書く: 出荷の検査 `pnpm check --phase=ship` / `pnpm typecheck` / eslint(区間で変わったファイル)/ 所有の検査(先端の check.mjs)/ notice の verify。

上流の失敗は 2 種類が全区間で続いた。どれも上流(合流地点)のファイルで、フォークのコードではない。

- `structure/cycles`(src に静的な値の import の輪が無い): auth の services/server と user の services/server の間に値の輪がある。先端でも落ちる
- 型のエラー: 区間ごとに増え、先端では 11 件。フォークのファイルには 1 件も出なかった

### 1. auth-port(`29f9d4b76`)

- 取り込み
  - merge はぶつからなかった(auth.config.ts・CATALOG.md・district-map.jsonl・startup.ts は自動で合わさった)
  - selfKeep が `backend-selection.json` をフォークの版に戻した
  - 段の作り直しで `generate extensions` が exit 1 で落ちた。理由は「口 auth の鍵が無い」
  - required_actions 1 の `pnpm workflow backend-selection fill` で `"auth": "firebase"` が入り、作り直すと通った
  - 区間の外の変更は 0 件
- フォークの書き換え: 無し
  - `auth/utils/password` の import はフォークに無い
  - Firebase Admin を直に呼ぶフォークのコードは無い
  - `firebase/auth` を読むのは authExtras の OAuth のフック。手順 5 で「そのまま」とされ、fork-entry で消える
  - フォークの UserLogin は `signIn` の戻りの `requiresReactivation` だけを読むので、そのまま動く
  - `token.admin` を読むルールは無い
- 検査
  - ship: 落ちた(cycles)
  - typecheck: 落ちた(上流 `localLogin.ts:56` の 1 件)
  - eslint: 69 ファイル 0 件
  - 所有: 0
  - verify: `pnpm check extensions` 通過。password の grep は空。test(authBackend・auth・phoneVerification)は 94 件中 89 通過、0 失敗
- notice が不明瞭だった所: 段の作り直し(/flux 5c)は required_actions より先に走る。そのため、フォークの self の `backend-selection.json` に auth の鍵が無い間は、generate extensions が必ず落ちる
  - 直せば通るので止まりはしない
  - 直しの案: required_actions 1 の後ろに「(/flux の段の作り直しの extensions は、この fill の前は "口 auth の鍵が無い" で落ちる。fill の後に作り直す)」と足す

### 2. user-lifecycle(`d14f87b9b`)

- 取り込み
  - ぶつかったのは `src/registry/district-map.jsonl` だけ(生成物。どちらかを取り、作り直しで書き直す)
  - self のファイルは無い。作り直しは通り、区間の外の変更は 0 件
- フォークの書き換え: 無し
  - フォーク自身の userCleanupHandlers・onDemoUserCreated.replace・users への直の書き込みは無い
  - demoUserPrune は `userBase.invalidateRequestMemo` と生の SQL の DELETE を持つが、eslint は通る
  - これは notice の notes のとおり、demo-expiry で消すまで残した
  - 手順 8 の DB トリガーは、写しに DB が無いので見ていない。台帳の notes に書いた
- 検査
  - ship: 落ちた(cycles)
  - typecheck: 落ちた(上流 `localLogin.ts`、`runLifecycleItems.ts:30,39,48`)
  - eslint: 74 ファイル 0 件
  - 所有: 0
  - verify: test(user・auth・accountLifecycle)は 224 件中 215 通過、9 飛ばし、0 失敗

### 3. auth-session(`00a9214a0`)

- 取り込み: merge はぶつからなかった。self のファイルは無い。作り直しは通り、区間の外の変更は 0 件
- フォークの書き換え: `src/app/api/auth/line/signin/callback/route.ts`(フォークの LINE サインイン)
  - 前は `establishSession({ user })` だった
  - 後は `bindVerifiedIdentity({ accountId: lineUserId, email: null, phoneNumber: null, authTime: 今, issuer: "https://access.line.me", method: "oauth" }, { providerType: "line" })` → `establishSession({ identity })`
  - この道は fork-entry で消えるが、型が通らないまま次の区間へは進めないので、この区間で揃えた
- notice の外でしたこと: lib line の `processCallback` は auth_time を返さないので、authTime は今の時刻にした
  - 再登録のアカウントリフレッシュ(`/api/account-lifecycle/reactivate`)は上流の route で、取り込みで `getSessionCarried` に揃っていた
- 検査
  - ship: 落ちた(cycles)
  - typecheck: 落ちた(上流のみ: `localLogin.ts`、`session/token.test.ts:86,89`、`runLifecycleItems.ts` ×3)。フォークの route は型が通った
  - eslint: 33 ファイル 0 件
  - 所有: 0
  - verify: test(auth・phoneVerification・authBackend)は 111 件中 106 通過、5 飛ばし、0 失敗
- notice が誤っていた所: verify の `` `git grep -n "issueSessionToken" -- src` lists only src/domains/core/auth/services/server/session/{sessionToken,token,establishSession}.ts `` は成り立たない
  - 上流そのものが `src/domains/core/auth/API.md:21`、`src/domains/core/auth/README.md:198,201`、`session/establishSession.test.ts` を出す
  - 直しの案: `` `git grep -n "issueSessionToken" -- 'src/**/*.ts' ':!*.test.ts'` lists only src/domains/core/auth/services/server/session/{sessionToken,token,establishSession}.ts ``

### 4. strict-maintenance(`301edec54`)

- 取り込み: merge はぶつからなかった。self のファイルは無い。作り直しは通り、区間の外の変更は 0 件
  - 上流の決済の 5 本の route が `maintenance: "always"` になった
- フォークの書き換え: 無し
  - フォーク自身のメンテの項目も、フォーク自身の `"pass"` の route・task も無い。notice の「boardgame-site none」のとおり
- 検査
  - ship: 落ちた(cycles)
  - typecheck: 落ちた(上流のみ: + `setting/utils/codeValues.test.ts:22`)
  - eslint: 25 ファイル 0 件
  - 所有: 0
  - verify: `maintenance: "always"` の grep は上流の 5 本。test(routeFactory・cron・setting)は 75 件中 74 通過、1 飛ばし、0 失敗
- 気づき(フォーク側): `src/config/domains/setting.config.ts` のコメントは「/signup/oauth は門の規則 signupOAuth で止めている」と言うが、規則 signupOAuth は開いている(defaultEnabled true、スイッチに無い)
  - フォークの古いコメントで、上流の問題ではない
  - Firebase の入口(oauthFlow redirect)は /signup/oauth を通るので、fork-entry の後はこの道が使われる

### 5. fork-entry(`0e81682a2`)

- 取り込み
  - ぶつかったのは district-map.jsonl だけ(生成物)。self のファイルは無い
  - 作り直しでは、ドメインの生成器が全フォークドメインを書き直した。差分は無かった
  - 区間の外の変更は 0 件
  - auth.config.ts のコメントの行は自動で合わさり、上流の新しい例の行が入った(古い thirdPartyProviders の例の行は消えた)
- 道具: `node .notices/20261130-133000-fork-entry.login-entries.mjs`
  - dry-run は「Extra の oauthFlow を消した」「thirdPartyProviders → loginEntries: ["google"]」を出した
  - `--apply` で書いた。2 回目の dry-run は「することなし(移し済み)」
- フォークの書き換え(commit `057453f1e`、24 ファイル、+102 −761)
  - `src/config/domains/auth.config.ts` に次の値を書いた
    - `loginEntries: ["google", "line"]`(今の画面の並び: Google → LINE)
    - `loginMethodWithdrawn: "refuse"`(旧 lineSignIn の退会者を断る決まり)
    - `sameEmailPolicy: "separate"`(今の動き)
    - `loginMethodDisplayNames: { line: "LINEユーザー" }`(旧 lineSignIn の FALLBACK_NAME)
  - `AccountDetails.tsx:96`: `user.providerType === "email"` → `credentialSummary.selfPasswordChange`
    - credentialSummary は上流の loader `loadMyPageAccountScreen` が返す。フォークの AccountScreen から AccountDetails へ props で渡した
  - 入口の画面: フォークの ThirdPartySignupOptions の代わりに、新しい `src/domains/authExtras/components/LoginEntriesWithNotice.tsx` を置いた
    - 中身は、上流の部品 `LoginEntries` + フォークのアプリ内ブラウザの案内 `InAppBrowserLoginNotice` + `openExternalBrowser=1` の除去
    - ログイン(`UserLogin.tsx` に `LoginErrorMessage`、`loginEntries` / `loginError` の props を足した)・登録(`Signup.tsx`)・事前登録(`EntrySignupSection.tsx`)の 3 つの写しで使う
    - それぞれの Screen は上流の loader の `loginEntries`(と `loginError`)を渡す
  - 消したもの
    - `src/domains/authExtras/components/ThirdPartySignupOptions.tsx`
    - authExtras のフック `useOAuthCredentialLogin`・`useOAuthPopupLogin`・`useOAuthRedirectLogin`
    - ドメイン `src/domains/lineSignIn`
    - `src/app/api/auth/line/signin/route.ts` と `.../signin/callback/route.ts`
  - フォークの門の規則 `src/featureGate/rules/lineLogin.ts` から signin の 2 本の住所を外した(連携の login・callback は残る)
  - `InAppBrowserBanner.tsx` のコメントを直した
- notice の外でしたこと・失ったもの
  - アプリ内ブラウザの案内: 上流の LoginEntries に置き場が無いので、外枠の部品で保った。見た目は「案内がボタンの列の中」から「入口の上」に変わった
  - Google のリダイレクト: 前は同じページで `signInWithRedirect` → `getRedirectResult` を済ませていた。今は上流の `/signup/oauth` の流れ。フォーク独自の「結果が無い時の案内」の toast は無くなった
  - LINE ログインの入切: 前は env `LINE_LOGIN_ENABLED`(門の規則 lineLogin)だった。今は上流の項目の `isConfigured`(`LINE_LOGIN_CHANNEL_ID` / `LINE_LOGIN_CHANNEL_SECRET`、フォークの `.env.example` と同じ名前)
    - チャネルの値があれば、`LINE_LOGIN_ENABLED` に関わらず入口に出る
  - 新しい LINE の利用者の行き先: 前は `/welcome`(`?line_signin=true&line_new_user=true`)だった。今は上流の `completeLoginMethod` が `redirect_after` へ返すだけで、新規の行き先が無い
    - フォークの `/welcome` の画面は残るが、誰も来なくなる
- manual_steps(LINE Developers の管理画面に `<origin>/api/auth/methods/line/callback` を足す): していない。人の手の作業で、写しには要らない
- 検査
  - ship: 落ちた(cycles)
  - typecheck: 落ちた(上流のみ: + `loginMethods/completeLoginMethod.test.ts:98`)。書き換えたフォークのファイルは型が通った
  - eslint: 118 ファイル 1 件。上流の `src/domains/core/auth/config.ts:8` の config-overrides/config-imports(config.ts が `@/domains/core/user/constants` を値で読む)
  - 所有: 0
  - verify
    - 道具の dry-run は「することなし」
    - grep は空にならない: 上流そのものの `src/domains/core/auth/README.md:114` が `thirdPartyProviders` を出す
    - test(auth・user・authBackend・oidcVerify・line)は 305 件中 294 通過、9 飛ばし、2 失敗
    - 失敗は上流の `localLogin.firebase.test.ts` の 2 件(`constants/registration.ts:8` の `filter(isRoleEnabled)` が undefined)。先端でも落ちる
- notice が誤っていた所: verify の `` `git grep -n -E "createFromProvider|findByProvider\(|thirdPartyProviders|ThirdPartySignupOptions" -- src scripts` is empty `` は、上流の auth の README の移行の行に当たる
  - 直しの案: `` `git grep -n -E "createFromProvider|findByProvider\(|thirdPartyProviders|ThirdPartySignupOptions" -- src scripts ':!src/domains/core/**'` is empty ``

### 6. demo-expiry(`ed17402a9`)

- 取り込み: merge はぶつからなかった。self のファイルは無い
  - 作り直しで vercel.json の crons を作り直した(plan hobby、9 タスク。差分は無い)
  - 区間の外の変更は 0 件
- フォークの書き換え
  - ドメイン `src/domains/demoUserPrune`(task `demoUserPrune:prune`)を消し、`generate extensions` と `generate district-map` を走らせた
  - `src/config/domains/demo.config.ts` を `{ guestExpiry: { enabled: true, days: 7 } }` にした(旧 task の既定の 7 日)
  - 手順 3: フォークが DAU・カウンター・マイルストーンの行を自分で消すコードは無い
- notice の外: 旧 task は手で走らせるもので、本番はデモログインを閉じているので定期にしていなかった。今は expiry-prune が毎日消す
  - 監査は 1 回 1 行の集計から、1 人 1 行(`user.hard_deleted`)に変わる。条件に `email IS NULL` が加わる
- 検査
  - ship: 落ちた(cycles)
  - typecheck: 落ちた。上流の 11 件 = 先端の 11 件と同じ
  - eslint: 19 ファイル 0 件
  - 所有: 0
  - verify: demoUserPrune の grep は空。`pnpm check extensions` は通過。test(demo・auth plugs・analytics・userCounter・milestone)は 87 件中 81 通過、6 飛ばし、0 失敗

## 上流の先端だけの検査

組み直した上流 `ed17402a9` だけで、型と 1 つの検査を回した。node_modules は写しのものを借りた。typescript 5.9.3 で、合流地点と同じ版。

- `pnpm typecheck`: 11 件
  - `analytics/plugs/userLifecycle/dailyActivities.test.ts:28`、`milestone/plugs/userLifecycle/milestones.test.ts:28`、`userCounter/plugs/userLifecycle/counters.test.ts:28`: 'via' が UserLifecycleEventBase に無い
  - `auth/services/server/localLogin.ts:56`: `RoleCategory | undefined` を `includes` に渡している
  - `auth/services/server/loginMethods/completeLoginMethod.test.ts:98`
  - `auth/services/server/session/token.test.ts:86,89`: 'carried' が無い
  - `setting/utils/codeValues.test.ts:22`: 'level'
  - `user/services/server/lifecycle/runLifecycleItems.ts:30,39,48`
- cycles の検査(`scripts/structure/cycles/cycles.test.mjs`): 値の輪 1 つで落ちる
  - 輪の中は auth の authPort・credentialStore・sessionInvalidation・identity/createProviderAccount・plugs、user の userService・wrappers・creation・registration・lifecycle・statusTransition・withdrawUser・extensions
- eslint `src/domains/core/auth/config.ts`: config-imports の 1 件
- test `localLogin.firebase.test.ts`: 2 件とも落ちる
- 4 つとも findings.md(`ship.checks`)に書いた。出荷の /sluice の検査で必ず落ちる

## ログイン(d4、AMENDMENT 1)

アプリは起動していない。確かめ方は a で、ボスの決定(2026-11-30)。実際のログインは計画書 02 の本番の写しでの予行で確かめる。ここでは、書き換えたコードを読んだことと写しのテストで、どの道がどこまで覆われたかを書く。

- Firebase(Google、oauthFlow redirect)
  - 入口: `listLoginEntries` が `google` を Firebase の入口(`/signup/oauth?provider=google.com&returnTo=…`)にする
  - 画面: 上流の `LoginEntries` が redirect の時に `router.push(href)` する
  - テスト: `loginEntries.test.ts`(並び・href・項目が勝つ・既定の並び)が通る
  - `/signup/oauth` 以降の流れ(`useFirebaseOAuthLogin`・`useOAuthCredentialLogin`)を覆うテストは写しの範囲に無い。読みだけ
- 管理者(local)
  - 道は `localLogin.ts` → `bindVerifiedIdentity` → `issueBoundSessionToken`。区間 3 で上流が揃えた
  - `ownPasswordRoleCategories` の既定は `["admin"]` で、フォークは書いていない
  - テスト: `localLogin.firebase.test.ts` は上流の不具合で落ちる(上の「先端だけの検査」)。この道を通るテストは写しで通っていない
  - `localLogin.ts:56` には型のエラーもある(動きは `includes(undefined)` = false で、管理者以外を断る向き)
- デモ
  - 道は `demoLogin.ts` → `trustSystemIdentity`。フォークは門 `demoLogin: false` で閉じている
  - `guestExpiry`(enabled、7 日)の後始末: `guestExpiry.test.ts`(demo の test に含まれる)が通る
  - デモログイン自体のテストは無い。読みだけ
- LINE
  - 道は上流の項目 `src/lib/line/plugs/loginMethods/line.ts`(`createLineLoginMethod`)→ `/api/auth/methods/line/start|callback` → `completeLoginMethod`
  - completeLoginMethod は findByIdentity(`https://access.line.me`, LINE の sub)→ 無ければ createWithIdentity → bindVerifiedIdentity → establishSession
  - 今いる LINE の利用者(provider_type line、provider_uid = LINE の sub)は同じ利用者として引ける(notice step 5)
  - テスト
    - `createLineLoginMethod.test.ts`(lib line)と `completeLoginMethod.test.ts` が通る
    - 後者は、フォークが選んだ値(sameEmailPolicy separate、loginMethodWithdrawn refuse、loginMethodDisplayNames)の分岐を含む
    - `identityServices.test.ts` も通る
  - LINE の管理画面への callback の URL の登録は人の手の作業で、していない
- 4 つとも、フォークの書き換えたファイル(画面の 3 つの写し、AccountDetails、LoginEntriesWithNotice、auth.config、demo.config)は型が通り、eslint も 0 件

## 片付け(d5)

- 本物のフォーク(後): `git -C /home/yokouchi/projects/boardgame-site status --short` は空、HEAD は `e7e124317`(2026-11-30T07:57Z)。前と同じ
- 写しの DB・env・Vercel には触れていない(env を写していない。DB を使う手順は走らせていない)
- scratch の `~/.team/_guild/20261129-125117/scratch/boardgame-site/`(試しの上流 2 つと写し)は `rm -rf` で消した
- 写しの中の commit(消えた。記録のため): `0247aaad4` / `c3fc8d103`(auth-port)、`94cc3f4be` / `88342fec3`(user-lifecycle)、`c0cd8d32a` / `1aaf84c16`(auth-session)、`e75fb5080` / `027d3a844`(strict-maintenance)、`54920361a` / `057453f1e`(fork-entry)、`c88782854` / `771494420`(demo-expiry)

## まとめ

- 6 区間とも、/flux の手順で止まらずに取り込めた。上流を出荷の形(catchUp)にした時に限る
- フォークの書き換えが要ったのは auth-session(LINE サインインの route)、fork-entry(LINE・入口・AccountDetails・設定)、demo-expiry(自前の削除をやめる)の 3 区間
- 上流の検査の失敗(cycles・型 11 件・config-imports・localLogin.firebase.test)は合流地点そのものにある。出荷の前に直す物
- notice の直しの案は 3 つ(auth-port の補足、auth-session と fork-entry の verify の grep)
