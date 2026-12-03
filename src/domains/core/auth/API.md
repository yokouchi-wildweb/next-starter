# auth — 公開の口と公開 hook

## Overview

auth の README の API を分けた文書(README が 20,000 字を超えるため)。新しい認証手段を足すときの公開の口と、画面を作り替えるときの公開 hook の契約を持つ。エンドポイントと連絡(メール)の鍵は `README.md` の API。

## API

### 新しい認証手段の公開の口

fork が上流に無いログインの方法を足すときに呼ぶ口。呼ぶ順: 身元の確認(fork)→ `createWithIdentity` → `bindVerifiedIdentity` → `establishSession`(`README.md` Usage「新しい認証手段」)。

| 口 | 置き場（import） | 引数 → 戻り値 | tx | 失敗時 |
|------|------|------|------|------|
| `establishSession` | `@/domains/core/auth/services/server/session/establishSession` | `{ cookies, identity: BoundIdentity, ip? }` → `{ sessionUser, requiresReactivation, expiresAt }` | なし（最終ログインの更新 `updateLastAuthenticated` も中でする） | `security_locked` / `pending` / `withdrawn` は 403 で何も書かない(`README.md` Internals「セッションを出す口」) |
| `createWithIdentity` | `@/domains/core/auth/services/server/identity` | `{ identity: { issuer, subject } } \| { account: { email, password } }` + `{ displayName, role?, ip?, tx? }` → `{ user, isNewUser, isRejoin }` | 呼び手の tx（savepoint、一番外は `withUserLifecycleTransaction`）か自分の 1 つ。`identity` は同じ TX で身元の行と login の許可。ログインの記録 signup は一番外のコミットの後 | 無いロールは 400。知らない発行元・Firebase の iss / `"local"` だけからの作成は 500（下の「身元の公開の口」）。`account` の同じメールは 409、ほかの提供元の誤りは 500。同時の作成の unique 違反は引き直して既存を返す |
| `findByIdentity` | `@/domains/core/auth/services/server/identity` | `{ issuer, subject }`, `{ tx? }` → 利用者（`localPassword` は null）\| null | 渡せば呼び手の tx | 知らない発行元は 500。状態は見ない（退会者を断る呼び手はこれで見る） |
| `listByIssuer` | `@/domains/core/auth/services/server/identity` | `issuer`, `{ page, limit }` → `{ results, total }`（作成の新しい順、公開の列） | なし | 知らない発行元は 500。全件は取らない |
| `issueOAuthState` / `verifyOAuthState` | `@/lib/line` | `{ redirectAfter, cookieName? }` → `{ state, nonceCookie }` / `{ state, cookies, cookieName? }` → `{ ok, redirectAfter }` | なし | 照合の失敗は `{ ok: false }`（戻り先を信用せず `/` へ。cookie は呼び手が消す）（[lib/line README](../../../lib/line/README.md#oauth-の-state-と-nonce-cookieissueoauthstate--verifyoauthstate)） |
| 名前の部品（`sanitizeUserName`・`lockUserName`・`isUserNameTaken`・`findAvailableSuffixedUserName`・`withUserNameGuard`） | `@/domains/core/user/entities/userName`・`@/domains/core/user/services/server/helpers/nameAvailability` | 名前の整形・ロック・使用中の判定・空き名 | `lockUserName` は tx の中で（終わりまで保持） | `withUserNameGuard` は使用中で 409。普通は `createWithIdentity` に任せる（[user README](../user/README.md#名前の公開の部品)） |

- 口に入れない物: 招待コード・流入の記録・プロフィール・登録の後の milestone(`user_registered`)。要るなら呼び手が `isNewUser` のときに行う(milestone は `runPostRegistrationMilestones`、`services/server/postRegistrationMilestones.ts`)
- `establishSession` の部品: `assertSessionStatus(user)`(`session/sessionToken.ts`)・`issueBoundSessionToken(identity: BoundIdentity, { maxAge? })`(`session/establishSession.ts`: route が自分で Cookie を書く道のトークン。状態の分岐と最終ログインは呼び手)・`carriedOfVerifiedCredential(verified)`(口 auth の照合の結果 → 運ぶ値)。署名の部品 `issueSessionToken` は口に出さない(呼ぶのは establishSession.ts と refreshSession だけ)
- `bindVerifiedIdentity(verified)` → `BoundIdentity | null`(`@/domains/core/auth/services/server/identity`): 照合した資格(`VerifiedCredential`)を利用者に結ぶ。身元(`verified.issuer` と `accountId`)で身元の表を `findByIdentity` と同じに引く。居なければ null、用途 login の許可が無ければ `LoginGrantMissingError`(403、`identity/bindVerifiedIdentity.ts`)、失効の境目より前・認証時刻なし(境目があるとき)は 401。状態の分岐はしない

### 外部の提供元の流れ(startConnection・completeConnection・removeConnectionUse)

`@/domains/core/auth/services/server/connections`。開始と戻りはルート `GET /api/auth/connections/[provider]/start`・`/callback` だけが呼ぶ(提供元の読み手 `connectionProviderRegistry` はルートが `@/wiring/authBackend` から渡す)。流れの中身は `README.md` Usage「外部の提供元のつながり」。

| 口 | 引数 → 戻り値 | 失敗時 |
|------|------|------|
| `startConnection` | `{ registry, providerName, use, redirectAfter, sessionUserId, cookies }` → `{ authorizationUrl }`(流れの cookie を `cookies` に置く) | 知らない提供元・使えない組は 404、セッションの無い login 以外は 401 |
| `completeConnection` | `{ registry, providerName, query, requestCookies, responseCookies, sessionUserId, ip? }` → `{ redirectTo, error }`(ログインならセッションの cookie を書く、足すなら許可を書く) | 知らない提供元は 404。ほかは投げずに `redirectTo` にコード(`LOGIN_ERROR_CODES` / `CONNECTION_ERROR_CODES`) |
| `removeConnectionUse` | `{ userId, identityId, use, reason, providers }` → なし | 無い・他人の許可は 404、最後のログインの方法は 409 |

### 身元の公開の口(createWithIdentity・findByIdentity・listByIssuer)

身元つきの作成・身元で引く・発行元で絞る一覧は auth の公開の口(D15(a))。身元の無い利用者(デモ・シミュレーター・管理画面で作るだけ)は user の公開の create で、ここを通らない(ハッシュの無い local の `"simulator:<uuid>"` の行も身元なし)。

- 発行元(issuer)の字面: 照合したトークンの `iss` そのもの(Firebase = `https://securetoken.google.com/<projectId>`)、iss の範囲より subject の範囲が狭い提供元は項目が範囲を足した字面(LINE = `https://access.line.me#provider=<提供者の ID>`、`@/lib/line` の `lineIssuer()`)、iss の無い提供元は項目の宣言した字面(X = `https://x.com`)、自前 = `"local"`(`LOCAL_AUTH_ISSUER`)。`firebase:` `line:` のような短い名前は作らない
- 引く(`findByIdentity`)・絞る(`listByIssuer`)は身元の表 `auth_identities`。作る(`createWithIdentity`)は行と同じ取引で身元の行と用途 login の許可も書く
- 呼び手は providerType を渡さない: 古い列(`provider_type`・`provider_uid`、02-6 まで作り手が書く)の値は auth の中の 1 か所(`identity/issuerReading.ts`)が決める
- 古い列のために残る制約: `identity` から作れるのは LINE の身元だけ(`canCreateFromIssuer`)。Firebase の iss だけからは作れない(Firebase の登録は今まで通り `registerFromAuth`、仮登録が身元を結ぶ)。自前(`"local"`)の身元はハッシュを持つので `account` の枝だけで作る。ほかの発行元は 500
- `account: { email, password }`: 口 auth(`getAuthOperations`)で提供元のアカウントを作り、選んだ実装の provider_type(firebase = `email`、local = `local`)と `email` の行にする。行の作成が失敗したら作ったアカウントを消す(消す失敗は記録だけ)。local の実装のアカウント作成は今は口が断る(`credentialStore` の create、S2 まで)
- 行を書くのは user の書き手 `userService.createIdentityUser`(auth だけが呼ぶ。既存・本登録待ち・退会者の再登録・名前の規則・節目 `created`(via identity)は [user API](../user/API.md#身元つきの利用者の書き手createidentityuser))
- `trustSystemIdentity(user, { reason: "demo" })` → `BoundIdentity`: 身元の証しの無い道(運ぶ値は強さ不明)。`isBoundIdentity(x)` = 作り手 2 つの物か
- `BoundIdentity` = `{ user(秘匿カラム localPassword は null = createCrudService の行と同じ形), carried, trust: "verified" | "system" }`。establishSession はこれしか受けない(形を真似た物は 500)
- `carried`(`SessionCarried`、照合の資格から作り手が作る: 手段は何を証したかを宣言する)= `{ authTime: 秒 | null, methods: ("pwd" | "link" | "sms" | "oauth" | "token")[], identity: { issuer, subject } | null }`。issuer = 検証したトークンの iss をそのまま(iss の無い手段は項目が宣言した固定の文字列、自前は `"local"`)、身元の証しの無い道は `identity: null`。分からない値は null / 空で書かない(強さ不明)。クレームと読み方は `README.md` Internals「セッションのクレーム」
- 運ぶ値を読む: `getSessionCarried()`(`services/server/session/getSessionUser.ts`)= 検証したトークンの値、セッション無しは null、古いトークンは強さ不明
- 状態を変えた後の出し直し: `refreshSessionForUser(cookies, user)`(`services/server/session/refreshSessionForUser.ts`)= 変えた後の DB の行を渡すだけ。セッションの利用者の組み立て(DB の値だけ)と運ぶ値の写し(`getSessionCarried` ?? 強さ不明)は auth が持つ。復帰の route(`POST /api/account-lifecycle/reactivate`)が呼ぶ

### 資格の要約(getCredentialSummary)

画面がパスワードの項目や方法の出し分けを providerType で書かずに読む要約(D14・D15(a))。

| 口 | 置き場（import） | 引数 → 戻り値 | 失敗時 |
|------|------|------|------|
| `getCredentialSummary` | `@/domains/core/auth/services/server/credentialSummary` | `userId` → `{ hasPassword, methods: AuthMethod[], selfPasswordChange }` \| null | 居なければ null |
| `GET /api/me/credentials` | `createMeRoute`（本人） | → 要約そのもの | 行が無ければ 404 |
| `GET /api/admin/user/[userId]/credentials` | `createApiRoute`（`roleCategories: ["admin"]`） | → 要約そのもの | 居なければ 404 |

- `hasPassword`: パスワードの資格を持つか(管理の認証のタブのパスワードの欄)。`selfPasswordChange`: 本人がマイページの手順でパスワードを変えられるか(マイページのパスワードの項目・変更の画面の入口)。`methods`: 使える方法(セッションのクレーム amr と同じ語)
- 今の列からの読み替え(`summarizeCredentials`、K3 で身元と資格の表に替わる): `email` → `{ true, [pwd, link], true }`、`local` でハッシュあり → `{ true, [pwd], false }`・ハッシュなし(シミュレーターなど)→ `{ false, [], false }`、`custom` → `{ false, [token], false }`、ほかの提供元(google.com・line・oidc・saml …)→ `{ false, [oauth], false }`
- ハッシュは読むだけで返さない。client の読み手: 本人 = `useCredentialSummary()` → `{ summary, isLoading, error }`(`@/domains/core/auth/hooks/useCredentialSummary`、client の口 `fetchCredentialSummary`、SWR のキー `hooks/keys.ts`)、管理 = `useAdminCredentialSummary`
- サーバーで描く画面は loader で `getCredentialSummary` を読んで渡す: `/mypage/account` の loader → `AccountDetails` の `credentialSummary`(パスワードの項目 = `selfPasswordChange`)、`/mypage/account/password` の loader(`selfPasswordChange` が偽かメール無しは `/mypage/account` へ)

### 管理者によるパスワード設定

| 口 | 置き場（import） | 引数 → 戻り値 | 失敗時 |
|------|------|------|------|
| `setAccountPassword` | `@/domains/core/auth/services/server/setAccountPassword` | `(userId, password)` → `void` | 空(trim の後)は 400「パスワードを入力してください」・利用者が無ければ 404・local / email 以外の認証方式は 400・提供元の失敗は 500「パスワードの更新に失敗しました」(未設定は素通し) |
| `POST /api/admin/user/[userId]/password` | route(管理者のみ) | body `{ password }` → `{ ok: true }` | 上と同じ |

- 保存先は `users.provider_type` で振り分ける: `local` = 自前の資格(口 auth の local の操作がハッシュにする)+ ロックアウトの数のリセットを 1 つの TX で | `email` = 資格の操作 `credentialOps.setPassword`(下の「資格の操作」の 3 段)。設定の後は `invalidateSessionsForUser`(reason `password_change`)で全セッションを失効
- user の `update` はパスワードを書かない(`newPassword` / `localPassword` は 400)

### 資格の操作(credentialOps)

提供元(口 auth の外部の実装)へ資格を書くのはここだけ(`@/domains/core/auth/services/server/credentials`)。3 段: ① 意図を積む(自分の短い書き込み)→ ② 取引の外で提供元を呼ぶ(断られたら意図を `failed` で閉じて投げる)→ ③ 呼び手が本体の取引で DB を書き `settle` で閉じる。

| 口 | 引数 → 戻り値 | 提供元へ |
|------|------|------|
| `createAccount` | `({ email, password, providerType }, tx?)` → `{ accountId, intentId }` | アカウントを作る(同じメールは `AuthAccountExistsError`)。作った id を意図に足す |
| `compensateAccount` | `({ providerType, providerUid, intentId }, tx?)` → `void` | 作ったアカウントを消し、意図を `compensated` で閉じる(消す失敗は記録だけ) |
| `setPassword` | `({ userId, account, password })` → `{ intentId }` | パスワードにする |
| `setLoginEmail` | `({ userId, account, email })` → `{ intentId }` | ログインの名前のメールにする |
| `setLoginPhone` | `({ userId, account, phoneNumber \| null })` → `{ intentId }` | ログインの電話にする(null = 外す) |
| `settle` | `({ intentId }, { userId?, tx? })` → `void` | ③ 意図を `done` で閉じる(`intentId` null は何もしない) |

- 提供元に写すのは資格だけ(メール・パスワード・ログインの電話)。表示名は写さない
- 自前(local)の実装は意図を積まない(`intentId` null。資格は自分の DB に呼び手の取引の中で書く)
- user の書き手は受け口 `userProviderAccount` の auth の項目ごしに使う(`create` / `remove` / `setPassword` / `setLoginEmail` / `setLoginPhone` / `settle`。user は auth を読まない)
- 表 `auth_intents`(`entities/authIntent/`): 操作・利用者・提供元の id・目標の値(メール・電話。秘密は書かない)・状態 `pending` | `done` | `failed` | `compensated`

### 公開 hook

認証の守り(reCAPTCHA・ID トークン・セッション更新・遷移)と form の処理は `hooks/` 直下の公開 hook が持ち、既定の部品は hook を呼んで描くだけ。契約 = hook の名前・引数・戻り値・form の項目名。

- 内部(公開 hook の中身): `hooks/registration/`・`hooks/signup/`(送信の流れ `submitFlow.ts` / `sendFlow.ts`・共通の送信 hook・formEntities)・`hooks/oauth/transition.ts`(OAuth の遷移の決め方)

#### 本登録 form(`/signup/register`)

| hook | 引数 | form の項目名 |
| --- | --- | --- |
| `useEmailRegistrationForm()` | なし | `email`（localStorage の認証済みメール、読み取り専用）・`name`・`password`・`passwordConfirmation`（double モードのみ）・`role`・`profileData`・`inviteCode`・`agreeToTerms`・`marketingConsent?`（上流の画面には無い） |
| `useOAuthRegistrationForm()` | なし | `email`・`name`（provider のプロフィールで初期化）・`role`・`profileData`・`inviteCode`・`agreeToTerms`・`marketingConsent?`（上流の画面には無い） |

戻り値(2 本共通。Email は `passwordConfirmationRequired` が加わる):

- `form`: `UseFormReturn<EmailRegistrationFormValues | OAuthRegistrationFormValues>`(zodResolver 済み。型は同じファイルから export)
- `onSubmit(values)`: `AppForm` の `onSubmit` に渡す。セッション確認(無し = 401 文言・Email はメール一致・OAuth は provider を検査)→ 未適用の招待コードなら止める → ID トークン + reCAPTCHA v3 で登録 → `refreshSession` → `/signup/complete` へ遷移(遷移ガード経由)
- `isLoading`: 登録 API の通信中
- `rootErrorMessage`: `form` の root エラー(`string | null`)。失敗の文言・429 silent の文言が入る
- `selectedRole` / `profiles`: `RoleProfileFields` に渡すロールとプロフィール設定
- `inviteCodeState`: `InviteCodeField` の `state`(`InviteCodeApplyState`)
- `recaptchaV2`: `{ open, siteKey, onClose, onVerify }`。v2 チャレンジが要求されたとき `RecaptchaV2Challenge` に渡す(`siteKey` が null の間は描かない)。v2 トークンを得ると保留中の内容で自動で再送する
- `rateLimitWarning`: `{ open, onOpenChange }`。429(silent でない)で開く `RateLimitWarningModal` 用
- `passwordConfirmationRequired`(Email のみ): パスワード(確認)欄を出すか
- `marketingConsent`: form の zod(`hooks/registration/*FormEntities.ts`)は省略可で受け、送信の流れ(`submitFlow.ts`)は項目がある時だけ payload に入れる(v2 の再送の payload にも)

#### メール送信 form(`/signup` のメール入力・`/entry` の事前登録)

| hook | 引数 | form の項目名 |
| --- | --- | --- |
| `useVerificationEmailSendForm({ urlAfterEmailSent })` | `urlAfterEmailSent`: 送信後の遷移先 | `email` |
| `useEarlyRegistrationSendForm({ urlAfterEmailSent })` | 同上 | `email` |

戻り値(2 本共通。メール認証は `recaptchaV2` が加わる):

- `form`: `UseFormReturn<EmailSendFormValues>`(zodResolver 済み。型は `useVerificationEmailSendForm` から export)
- `onSubmit(values)`: `AppForm` の `onSubmit` に渡す。登録済みのメールなら root エラーで止める →(メール認証のみ reCAPTCHA v3)→ メールアドレスを localStorage へ保存(本登録 form が読む)→ リンクを送信 → `urlAfterEmailSent` へ遷移
- `isSubmitting`: 送信中(事前登録は登録済み確認中も含む)
- `rootErrorMessage`: `form` の root エラー(`string | null`)。登録済み・送信失敗の文言
- `recaptchaV2`(メール認証のみ): `{ open, siteKey, onClose, onVerify }`。`RecaptchaV2Challenge` に渡す。v2 トークンを得ると保留中のメールアドレスへ自動で再送する

#### ログイン form(`/login`)

| 名前 | 引数 | 戻り値 |
| --- | --- | --- |
| `useEmailPasswordLogin()`(hook) | なし | `{ signIn, isLoading }`。`signIn({ email, password })` → `{ session, requiresReactivation }`(session = 認証の口のログインしたアカウント `AuthClientSession`、失敗は投げる) |
| `UserLoginEmailForm`(部品、入口 `@/domains/core/auth/components/UserLogin`) | `redirectTo?: string`(ログインの後の移り先、既定 `"/"`) | メールとパスワードの欄・パスワードを忘れた人へのリンク・誤りの文・送信ボタンを描く |

- `UserLoginEmailForm` は入力の状態・送信(二重の送信を止める)・休会中の利用者の `/reactivate` への移動・失敗の文「ログインが失敗しました」を自分で持つ。既定の `UserLogin` もこれを描く
| 部品 | props | 描く物 |
| --- | --- | --- |
| `UserLogin`(セクションコンテナ) | `redirectTo?`・`loginEntries: LoginEntry[]`(必須、loader の `listLoginEntries`)・`loginError?: LoginMethodErrorCode \| null` | 失敗の知らせ・メールのフォーム・入口の一覧・新規登録へのリンク |
| `LoginEntries`(入口 `@/domains/core/auth/components/LoginEntries`、`Signup` からも) | `entries: LoginEntry[]`・`redirectTo?`(小窓でログインした後の戻り先) | 「または」の区切りと入口ごとのボタン(項目 = 開始の route へのリンク、Firebase = `oauthFlow` に従い `/signup/oauth` か小窓。押した時の流れは `useLoginEntryActions`)。入口が無ければ何も描かない |
| `InAppBrowserGuide`(入口 `@/domains/core/auth/components/InAppBrowserGuide`) | `providers: { name, label, inAppBrowserUsable }[]`(画面に並ぶ方法、提供元の項目の宣言) | アプリ内ブラウザの中で使えない方法がある時だけ、その名前を入れた案内(`authConfig.inAppBrowser.texts.guide`、`{providers}`)と『外のブラウザで開く』(移る手段が無い iPhone ほかは手順の文 `iosSteps` とページの URL)。方法のボタンは呼び手が並べ、押せるまま(D64 (3)) |
| `LoginErrorMessage`(入口 `@/domains/core/auth/components/LoginError`) | `code?: LoginMethodErrorCode \| null` | コードごとの決まった文言(invalid_state・provider_error・rejected・forbidden・failed・linked_account・withdrawn)。無ければ何も描かない |

- `Signup`(セクションコンテナ)も `loginEntries: LoginEntry[]` を必須で受ける(`/signup` の loader が作る。`/entry` の `EntrySignupSection` も同じ)
- 並べ方を変える Screen は部品を並べ、見た目ごと作り直すなら hook を呼んで自分の form を描く

#### OAuth の登録・ログイン(`/signup/oauth`)

| hook | 引数 | 戻り値 |
| --- | --- | --- |
| `useOAuthSignupFlow({ provider, redirectTo })` | `provider?: UserProviderType`・`redirectTo?: string`（登録済みユーザーのログイン後の遷移先、既定 `"/"`） | `{ phase, requiresReactivation }` |

- 中で `useOAuthPhase`(認証の段階: initial / redirecting / processing / completed / alreadyRegistered / invalidProcess)を進め、段階が決まると移る: `completed` = `authConfig.signup.afterVerificationPath?method=thirdParty` へ遷移ガード経由 / `alreadyRegistered` + 休会中 = `/reactivate` へページの読み直し / `alreadyRegistered` = `redirectTo` へページの読み直し(利用者が替わる、D139)。成功トースト「登録済みユーザーでログインしました」は session の要求(`announce: "alreadyRegistered"`)で route が積む redirect の cookie から読み直しの後に出る(`constants/loginAnnouncement.ts`、`src/lib/toast` の redirect)
- 画面は `phase` ごとの表示(読み込み中・`InvalidProcessState`)だけを描く。`useOAuthPhase` は段階だけが要る呼び出し向けに残る(遷移はしない)
- 小窓の方式(`authConfig.oauthFlow: "popup"`): `useFirebaseOAuthLogin()`(`hooks/oauth/useFirebaseOAuthLogin.ts`)→ `{ oauthFlow, loginWithPopup(providerType) }`。`loginWithPopup` はボタンの操作の中で呼ぶ(小窓は利用者の操作の中でしか開けない)→ `{ outcome: "completed" }`(仮登録した。本登録へ)\| `{ outcome: "alreadyRegistered", requiresReactivation }`(ログインした。休会中は `/reactivate`)。移る先は画面。`oauthFlow` が `redirect` なら投げる(入口の href へ移る)
- アプリ内ブラウザ: `useInAppBrowser()`(`hooks/useInAppBrowser.ts`)→ `{ detection, inside, reopen() }`。見分け(lib `inAppBrowser` の `detectInAppBrowser`)は描いた後に行う(サーバーの描画と最初の描画は `detection` null・`inside` false)。`reopen()` は手段が url / intent なら移り、text なら何もしない。見分けは案内のためだけで、許す・断るに使わない
- 根の常駐の項目 `plugs/rootMounts/inAppBrowserBanner`: どのページでも開き直しの印(`openExternalBrowser`)を URL から消し(印がある時だけ `replaceState`)、`authConfig.inAppBrowser.banner` が true(既定 false)でアプリ内ブラウザの中なら画面の下に帯(`texts.banner` と『外のブラウザで開く』、閉じられる)
- 入口のボタンの流れ: `useLoginEntryActions({ redirectTo? })`(`hooks/oauth/useLoginEntryActions.ts`)→ `{ openFirebaseEntry(entry), pending, errorMessage }`。`openFirebaseEntry` は Firebase の入口を押した時に呼ぶ: redirect なら入口の href へ、popup なら小窓 → 仮登録 = 本登録へ(遷移ガード経由)/ ログイン = 読み直しで戻り先(休会中は `/reactivate`)。小窓を開けない・失敗 = `errorMessage` に決まった文言、利用者が閉じた = 黙る。入口を自分の Screen で並べ直す fork は部品を写さずこれを呼ぶ
  - 後処理は `useOAuthCredentialLogin().completeLogin(providerType, credential)`(抽出 → 存在の確認 → セッション / 仮登録、409 は登録済みとして、失敗したら Firebase のサインインを解く)
  - 小窓の誤り: `isPopupBlockedError(error)`(開けなかった。案内を出す)・`isPopupClosedByUserError(error)`(利用者が閉じた。黙ってよい)
  - Firebase の OAuth の入口と一緒にシート 02 で退役する

#### ログインの入口(サーバーの読み手)

- `listLoginEntries(registry, { redirectTo? })`(`@/domains/core/auth/services/server/loginEntries`)→ `LoginEntry[]` = `{ name, label, kind: "method", href }` \| `{ name, label, kind: "firebase", href, providerType }`。loader が `@/wiring/authBackend` の `connectionProviderRegistry` を渡す。並び・飛ばす名前・href は `README.md` Usage「ログインの入口」

#### 画面の処理(`/email/verify`・`/logout`・`/signup/complete`)

既定の `_screen` 部品はこの hook を呼んで描くだけ(部品は上流専用・約束なし、引数は足さない)。

| hook | 引数 | 戻り値 |
| --- | --- | --- |
| `useEmailChangeVerification({ oobCode? })` | `oobCode?: string \| null`（省略 = URL の `?oobCode=` を読む。`null` = コードなし） | `{ phase, newEmail, error, loginHref }` |
| `useAutoLogout({ redirectTo })` | `redirectTo: string`（ログアウト後の遷移先。loader が内部パスに限定した値） | `{ isLoading, error, retry }` |
| `useSignupComplete()` | なし | `{ isChecking, isValidTransition }` |

- `useEmailChangeVerification`: `phase` = `initial` / `checking_auth` / `require_login` / `processing` / `completed` / `error`。ログイン済みなら確認コードの情報を引き → Firebase で変更を適用 → サーバーの DB を同期して `completed`。`loginHref` = `/login?returnTo=<今のパス + oobCode>`(未ログインのときのログインのリンク)。`error` は表示用の文言
- `useAutoLogout`: mount で 1 回だけ `useLogout` の logout を呼ぶ(StrictMode の 2 回目の effect でも 1 回)。成功で `redirectTo` へページの読み直し(D139)。失敗は `error`(`HttpError | null`)に入り、`retry()` で呼び直す(手動のボタンは `LogoutButton` でもよい)
- `useSignupComplete`: 遷移の守り(`/signup/register` からのトークン付き遷移だけを通し、それ以外はエラー画面)と、正当な遷移でのサインアップ完了コンバージョン(mount あたり 1 回、env 未設定なら何もしない)。`isChecking` の間は読み込み中を描く
