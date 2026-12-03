# auth ドメイン

## Overview

認証(誰であるか)とセッション、ページ / API の認可ガードを担う core ドメイン。ユーザー属性・ステータス・ロールの定義は [user ドメイン](../user/README.md) の責務で、auth はそれを「ログイン・登録・セッション・ガード」の文脈で使う。

- 置き場: サーバーの処理 `services/server/`(セッション `session/`・ページの守りに渡す部品 `authorization.ts`・API の Factory に渡す部品 `apiAccess.ts`・強制失効・仮登録 / 本登録・ログイン・認証のメール)| `/api/auth/*` を呼ぶ ClientService `services/client/` | 公開 hook `hooks/` | 部品 `components/`(SMS 認証の部品は core/phoneVerification、デモのログインは core/demo)| 連絡の定義 `plugs/messages/` | API の Factory の利用者の束 `plugs/routeFactoryUser/session.ts`(点 routeFactoryUser の上流の項目、1 行スイッチ。既定 `session.default.ts`、fork は差替点 `authRouteFactoryUser` で替える)| ページの守りの利用者の束 `plugs/pageGuardUser/session.ts`(点 pageGuardUser の上流の項目、1 行スイッチ。既定 `session.default.ts`、fork は差替点 `authPageGuardUser` で替える)
- 提供元のアカウントへの副作用は節目の tx の段で送り箱に積むだけ(取引の中で提供元を呼ばない。tx の段で `getAuthOperations` を呼ぶと `ProviderCallInLifecycleTxError`): 項目 `plugs/userLifecycle/providerAccount.ts` が hardDeleting で `auth.deleteAccount`(行が消える前に読んだ id)、`plugs/userLifecycle/sessionInvalidation.ts` が banned / security_locked で `auth.revokeSessions`、banned で `auth.disableAccount`(true)、banned → active で `auth.disableAccount`(false)。処理の項目は `plugs/outboxHandlers/`(在らないアカウントは成功 = 何度届いても同じ)。提供元がアカウントを持たない local(自前の資格)と custom(デモ利用者。Storage の custom token の uid は users.id で providerUid ではない)は積まない。行は user の `findProviderAccount(userId, tx)`
- ログインの名前(メール・電話)の提供元への書き込みは節目に無い: 書き換える user の書き手(`userService.update` / `updateSelf`、`confirmEmailChange` もこれを通る)が受け口 userProviderAccount の `setLoginEmail` / `setLoginPhone`(資格の操作の 3 段)を呼び、節目の TX で settle する
- 送り箱は上流で既定の開(機能 outbox)。認証の口に firebase を選ぶと宣言の `requiresFeatures: ["outbox"]` で、閉じたままなら生成と検査が止まる。自前の local だけの fork は `src/config/featureGate/switches.config.ts` で閉じてよい
- 提供元(口 auth、[lib/authBackend](../../../lib/authBackend/README.md))はサーバーのサービスから `services/server/authPort.ts` の `getAuthOperations(tx?)` だけで呼ぶ(選んだ実装に local の store `credentialStore.ts` を束ねた操作)。サービスは Firebase Admin を直に呼ばない。例外はカスタムトークン(`createFirebaseToken`・`localLogin`。chatRoom の Firestore 用、口の外)
- 画面の側の提供元(口 auth の点 authClient、`@/lib/authBackend/client`)はフックから `services/client/authClientPort.ts` の `getAuthClientOperations()` だけで呼ぶ(選んだ実装に local の時のアプリのセッションの操作 = 自前のログイン `localLogin`・`logout` を束ねた操作。local のログインの応答は `AuthClientSignIn.app` で戻り、`requiresReactivation` をそこから読む)
  - 載せたフック: `useEmailPasswordLogin`・`useLogout`・`useChangePassword`・`useResetPassword`・`useCheckActionCode`・`useEmailChangeVerification`・`useEmailLinkSignIn`・`useVerificationPhase`
  - 文言の表は提供元の誤りの名前で引く: 口の誤りは元の誤りを `cause` に持つので `providerErrorCode(error)` で読む。画面に出す HttpError は `toAuthHttpError`(cause のサーバーの文言を優先)
  - 直に呼ぶまま残す所(口の外): 外部ログイン(OAuth: `useThirdPartyLogin`・`hooks/oauth/`・`useOAuthRegistrationForm`・`utils/createOAuthProvider`・`utils/extractOAuthCredential`。提供元の項目 connectionProviders へ移る)、本登録の送信 `hooks/registration/`(メールと外部ログインの登録が共通で、外部ログインの提供元の id を読む。口に提供元の id は足さない)、chatRoom の Firestore 用の Firebase の写し(`useAdminLogin`・`useFirebaseAuthSync`・chatRoom の `chatFirebase`。カスタムトークン、口の外)、デモの画面(Google のリダイレクト・ポップアップ)、電話番号の確認(core/phoneVerification、別に載せる)
  - local の store = users の `providerType local` の行。読み書きは user の公開の `userService.localCredentials` だけ(呼び手の TX を受け、ハッシュをそのまま書く)。名前・状態は書かない。行を作る・消すのは口から扱わない(`AuthOperationUnsupportedError`)
  - 口の誤りは各サービスが今までの DomainError(同じ文言・状態コード)に写す。未設定(`BackendNotConfiguredError` の子)は写さず素通し(`rethrowIfNotConfigured`)
- API ルートは `src/app/api/auth/**`、画面は `src/app/(user)/(auth)/**`(login / signup / logout / reactivate / restricted / password / email 等)と `src/app/admin/login/`

### アカウントとプロバイダ

- プロバイダごとに独立したアカウント: 同じメールアドレス・氏名でも、登録経路(プロバイダ)が違えば別の `users` 行
- 利用者の識別キーは身元 `(issuer, subject)`(身元の表 `auth_identities`、Internals「身元と用途の表」。ログインの道は 02-5 からここを引く)。メールアドレスは識別キーではない
- 古い列 `(provider_type, provider_uid)`(`users_provider_type_uid_idx` で UNIQUE)は今の作り手がまだ書く(02-6 まで、D29)
- `provider_type` は Firebase Auth の `providerId` をそのまま使う(`google.com` / `yahoo.com` 等。クライアント / サーバー間で追加の対応表が要らない)。値の一覧は `user/constants/provider.ts`(`USER_PROVIDER_TYPES`)
  - `email`: Firebase Email Link 登録。`provider_uid` = Firebase UID
  - `local`: 管理画面で作るアカウント(管理者)。Firebase に依存せず、アプリでハッシュ化した `local_password` で認証
  - サードパーティ(Google / Yahoo! / Facebook / X(twitter.com) 等): Firebase の OAuth(`signInWithRedirect`、`oauthFlow: "popup"` なら `signInWithPopup`)。出すかと順は `authConfig.loginEntries`(Usage「ログインの入口」)。Firebase の OAuth の入口はシート 02 で退役する
- 管理者と一般ユーザーは単一の `users` テーブル。区別は `role`(ロールカテゴリ admin / user)で、`provider_type` とは独立
- スキーマの分担: user ドメインがユーザー属性のスキーマを持ち、auth はそれを拡張して認証文脈の検証(パスワード確認・認証情報の整合性など)を加える(`entities/schema.ts`)
- LINE / X の `/api/auth/line/*`・`/api/auth/x/*` はログイン済みユーザーへの外部アカウント連携(`userLineProfile` / `userXProfile` に紐付け)で、ログイン手段・アカウント作成ではない([lib/line](../../../lib/line/README.md) / [lib/x](../../../lib/x/README.md))

## Usage

### 登録フロー(仮登録 → 本登録)

メール / サードパーティとも仮登録 API に統一し、`(provider_type, provider_uid)` で UPSERT して `status=pending` を作ってから本登録で `active` にする。

1. `/signup` — メール入力(またはプロバイダ選択)。メールは `POST /api/auth/send-email-link` で Firebase のサインインリンクを送り、`/signup/email-sent` で送信完了を案内。continueUrl は `/signup/verify`
2. `/signup/verify`(メール)/ `/signup/oauth`(サードパーティ)— Firebase でサインインし、ID トークンを `POST /api/auth/pre-register` へ
3. 仮登録(`services/server/preRegistration.ts`)— ID トークンを検証し、本登録済み(`USER_REGISTERED_STATUSES`)なら 409。未登録 / pending / withdrawn(再入会)なら pending で作成・更新(実体は user ドメインの `preRegisterFromAuth`)
4. `/signup/register` — 本登録フォーム。`POST /api/auth/register`(`services/server/registration.ts`)で `active` 化(user ドメインの `registerFromAuth` → `activate`)し、セッション Cookie を発行
5. `/signup/complete`

- 本登録が終わるまでは何度でも仮登録をやり直せる(だから UPSERT)
- 管理画面からのユーザー作成は仮登録 / 本登録を経由しない(user ドメインの `services/server/creation/console/`)

登録まわりの関連の仕様:

- サインアップの入切は門番の規則 `src/featureGate/rules/signup.ts`(閉で画面・API とも `/signup-closed` へ、`src/featureGate/README.md`)、mode は `user/config.ts` の `signupMode`。`mode="earlyRegistration"`(事前登録)では `/signup` → `/entry` にリダイレクトされ、`POST /api/auth/send-early-registration-link` を使う(`src/proxies/redirect.ts`)
- 招待コード: `register` の `inviteCode` は「非空 = その値を使う / `""` = 明示的に辞退(cookie に頼らない)/ undefined = 招待リンクの cookie に頼る」。消し込みは `INVITE_CODE_REDEEM_SCOPE`(invite 種別のみ)で、失敗しても登録は止めない → [referral README](../referral/README.md#サインアップフロー統合)
- 流入経路: 本登録時に attribution cookie から `recordSignupAcquisition`(bestEffort)→ [userAcquisition README](../userAcquisition/README.md)
- 登録の後の処理(登録ボーナスなど): 本登録の守りの後に milestone のトリガー `user_registered` が 1 回発火する(1 人 1 回・付与と記録は同じ tx・失敗しても登録は止めない)→ [milestone README](../milestone/README.md#user_registered)
- 宣伝の同意: `register` の `marketingConsent`(省略可の boolean)。中身は Internals「宣伝の同意」。チェックを出す fork は自分の登録の Screen(`_components/`)の form に `marketingConsent` のチェック(例 `SingleCardCheckbox`、既定の値は fork が決める。事前の同意を求める国ではオフ)を足す
- 表示名の検証・一意性: `UserNameSchema` と `withUserNameGuard`(本登録の `activate` で適用)→ [user README 表示名節](../user/README.md#表示名--ユーザー名バリデーションと一意性)

### セッションを出す(establishSession)

新しい認証手段(fork の LINE ログインなど)の route は、身元を確かめて利用者に結んだ(`BoundIdentity`、下の「確かめた身元を利用者に結ぶ」)後に `establishSession` を呼ぶ。`establishSession` は `BoundIdentity` しか受けない(形を真似た物は 500)。

```ts
import { establishSession } from "@/domains/core/auth/services/server/session/establishSession";

const response = NextResponse.json({ ok: true });
const { sessionUser, requiresReactivation, expiresAt } = await establishSession({
  cookies: response.cookies, // 応答の Cookie
  identity,                  // bindVerifiedIdentity(照合した資格)か trustSystemIdentity(デモ)の戻り値
  ip,                        // ログインの記録に残す IP（省略可）
});
```

### 確かめた身元を利用者に結ぶ(bindVerifiedIdentity)

`services/server/identity`(入口 `index.ts`)。ログイン・本登録・仮登録・メールのリンク・提供元の項目(connectionProviders)が全部通る 1 つの関数(D13)。身元の表で引き、用途 login の許可が無い身元は `LoginGrantMissingError`(403、D54 (5) D100)。

```ts
import { bindVerifiedIdentity } from "@/domains/core/auth/services/server/identity";

const verified = await getAuthOperations().verifyCredential({ kind: "idToken", token: idToken }); // 照合(401 は呼び手)
const identity = await bindVerifiedIdentity(verified);
if (!identity) throw new DomainError("ユーザー情報が見つかりません", { status: 404 }); // 居ない時の扱いは呼び手(404・400・作る)
```

- 利用者を引く(身元 = 照合した iss と accountId を `findByIdentity` で)→ 居なければ null → 居れば認証時刻 `authTime` と `sessions_invalidated_at` を比べる(境目があって前・無いなら 401「認証情報の検証に失敗しました」)→ `BoundIdentity { user, carried, trust: "verified" }`(user は秘匿カラム localPassword を null にした行 = createCrudService の戻り値と同じ形、carried は照合の資格の時刻・手段・身元)
- 状態の分岐はしない(登録の流れは pending の利用者を結ぶ)。セッションの分岐は `establishSession` の `assertSessionStatus`
- 本登録は結ぶのを 2 回: 本登録の前(pending の利用者・境目の比べ)と `registerFromAuth` の後(セッション用)。利用者を差し替える道具は無い
- 身元の証しの無い道(デモ)は `trustSystemIdentity(user, { reason: "demo" })`(`trust: "system"`、運ぶ値は強さ不明 = idn なし)。足すときは `SystemTrustReason` に名前と理由を足す
- `BoundIdentity` は型の印とモジュールの中の印(WeakSet)の 2 重で、作り手 2 つの外では作れない(`isBoundIdentity`)

### 外部の提供元のつながり(lib authBackend の増設点 connectionProviders の項目 × 用途、auth.connectionFlows)

提供元(LINE・X・Google …)でのログインと、ログイン中の利用者に用途(login・notify・api …)を足すのは同じ流れ。項目は提供元と話して身元を返すだけで、身元・許可・鍵・情報・セッションは auth が持つ(項目の作り方は `src/lib/authBackend/README.md` Extension、用途は Extension「用途」)。

- ルート: `GET /api/auth/connections/[provider]/start?use=<用途、省略 login>&redirect_after=<サイト内のパス>` → 提供元の認可の画面 → `GET /api/auth/connections/[provider]/callback`(`[provider]` = 項目のファイル名、知らない提供元・使えない組は 404)。送り出すだけ(小窓は使わない)。どちらもメンテナンス中も通す
- 提供元の読み手はルートが `@/wiring/authBackend` の `connectionProviderRegistry` を読み、サービス(`services/server/connections`: `startConnection`・`completeConnection`)へ渡す(ドメインは wiring を読まない、D16)
- 流れの種類: セッションが無い = ログイン(用途は login だけ、ほかは 401)/ ログイン中 = その利用者に用途を足す(login も足せる)。組は設定 `connections` で出していて、提供元・用途の項目が在る物だけ(`connectionCatalogOf`)
- 開始と戻りをつなぐ cookie(`connections/flow/flowState.ts`): 提供元ごとに 1 つ(`auth_connection_<名前>`、path は `/api/auth/connections/<名前>`、httpOnly・lax・600 秒)。中身は乱数の state・nonce・PKCE の code_verifier と、用途・種類・足す時に始めた利用者・戻り先。戻りで照らし、成功・失敗とも消す
- 提供元に渡す戻り先は `getAppBaseUrl()` + `/api/auth/connections/<名前>/callback`(Host ヘッダからは作らない)
- 戻りの順: state の照合 → 提供元の誤り・コード無し → 組が今も使えるか → 足す時は今のセッションが始めた利用者のままか → 項目の `verify`(用途つき)→ 身元の発行元が項目の `issuer` と同じか(違えば断る。自前の `"local"` を名乗る項目は 500)
- ログイン(`connections/login.ts`): 身元の表 `auth_identities` で (issuer, subject) を引く(Internals「身元と用途の表」)
  - 居ない: 発行元と subject から作れる提供元(今は LINE だけ)なら、受け口 `externalIdOwners` に聞いてから(設定 `sameEmailPolicy`: `guide`・`ask` = 作らず `linked_account` / `separate` = 作る)`createWithIdentity`(同じ取引で身元の行・login の許可・節目 `linked`)。作れない提供元(Google・X)は `not_registered`(新規は 02-6 の登録の流れ)
  - `withdrawn`: 設定 `loginMethodWithdrawn`: `rejoin`(既定)= 上流の再登録の規則 / `refuse` = `withdrawn` で断る。`pending` も `createWithIdentity`
  - `bindVerifiedIdentity`(手段 `oauth`): 身元に用途 login の許可が無ければセッションを出さず `no_login_grant`(D54 (5) D100)
  - 同じ取引で身元の最終使用・許可の最後の認証の時刻・情報の入れ物(届いた項目だけ)、新しく作った利用者なら用途 login の項目の `granted` → `establishSession`
  - 表示名: 設定 `loginMethodDisplayNames[<名前>]` → 項目の `defaultDisplayName` → 作り手の既定「ユーザー」
  - 認証時刻: 項目が返さなければコードを交換した時刻(提供元が今このブラウザにコードを出した = 利用者が今提供元を通った)
- 用途を足す(`connections/addUse.ts`、D49 D112): 足す用途ごとに提供元の認証を 1 回通る(それがつなぐ操作そのもの。本人確認のやり直しの仕組みは無い)。1 つの取引で
  - 戻った身元は始めた利用者の物か、まだ誰の物でもない物だけ(別の利用者の物 = `held_by_other`)
  - 用途の `perPersonLimit`: その身元がまだ用途を持たず、利用者が上限まで持っていれば `limit_reached`
  - 身元の行・許可(提供元が許した範囲・最後の認証の時刻)・鍵(用途の `keyStorage` の枠だけ、暗号にして)・情報の入れ物。新しい許可なら用途の項目の `granted` と監査 `auth.connection.granted`
  - 用途 login を新しく足したら、取引の後に知らせ `auth.loginAdded`(メールのある利用者だけ)
- 用途を外す(`connections/removeUse.ts` の `removeConnectionUse`、ルートは 02-7 のつないでいるアカウントの画面と一緒に): ログイン中のセッションだけで足りる。1 つの取引で
  - 最後のログインの方法(login の許可を持つ身元。自前のパスワードの身元も持つ)は外させない(409)
  - 許可を消し、用途の項目の `removed`(理由 user | admin | provider | withdrawn)と監査 `auth.connection.removed`
  - 残る許可のどれも頼まない情報を消す。どれも指さない鍵は使えない印を付けて送り箱 `auth.revokeProviderKey` で提供元の側で取り消してから消す(取り消しの処理は入口の道具 `connectionProviders` を cron の outbox-dispatch から受ける。押す時は保留)
  - 許可も鍵も残らない身元の行を消す
- 戻り先: 成功 = 開始の `redirect_after`(既定 `/`、休会中のログインは `/reactivate`)。失敗はログイン = `/login?login_error=<code>`(`invalid_state`・`provider_error`・`rejected`・`forbidden`・`withdrawn`・`linked_account`・`no_login_grant`・`not_registered`・`failed`)、足す = 戻り先に `?connection_error=<code>`(`invalid_state`・`provider_error`・`rejected`・`forbidden`・`held_by_other`・`limit_reached`・`not_available`・`failed`)。中身はサーバーの記録だけ

### 提供元の出来事(webhook、auth.connectionEvents、D54 (6) D61 (4))

- 受け口: `POST /api/webhook/[provider]`(`[provider]` = 提供元の項目の名前、LINE は `/api/webhook/line`)。ルートは `connectionProviderRegistry` を渡し `receiveConnectionEvents`(`services/server/connections/events`)を呼ぶ。メンテナンスはどの段でも受ける(`"always"`)
- 順: 項目の webhook を引く(`findWebhook`、無い・設定が揃わない = 404)→ 署名(通らない = 401)→ 出来事に解く(解けない = 400)→ 出来事ごとに受け取りの記録(providerEvent、provider = 項目の名前、payload = 解いた出来事。処理済みの重複は渡さない)→ 厳しい段は記録だけ / ほかは 1 つずつ処理
- 処理(`dispatch.ts`): 記録 1 行 = 1 つの取引(送り箱の `withOutbox`)。行を押さえ(`claimUnprocessed`、受け口と後で流す側が 2 度処理しない)→ 主の身元を `auth_identities` の (issuer, subject) で引く → 提供元 × 種類の合う項目を並びの順に(身元が無くても呼ぶ)→ 処理済みの印
- 失敗: 項目が投げたら取引ごと戻り、取引の外で回数と誤りを数える。応答は 200 のまま。上限(`RECEIPT_MAX_ATTEMPTS`)に達した行は隔離(後で流さない、記録 1 行)
- 後で流す: cron `connection-events-replay`(5 分ごと、メンテナンス `"pass"`)の `runConnectionEventReplay`: webhook を受ける項目の未処理の行を、受けて 1 分より前の物から古い順に、予算の内で

### ログインの入口(loginEntries・listLoginEntries)

ログイン・サインアップの画面に出す外部ログインの入口は設定の並びで決まる(`authConfig.loginEntries`、既定 `[]` = 出さない)。

- 名前 = connectionProviders の項目の名前(項目のファイル名、例 `line`)か Firebase の OAuth の入口(`google`・`yahoo`・`facebook`・`twitter`)。同じ名前なら項目が勝つ(Firebase の OAuth の入口が退役しても同じ名前で Google の項目へ移れる)
- 読み手 `listLoginEntries(registry, { redirectTo? })`(`services/server/loginEntries.ts`、loader が `@/wiring/authBackend` の `connectionProviderRegistry` を渡す)→ 並びの順の `LoginEntry[]`
  - 項目: `{ name, label(項目の label), kind: "method", href: /api/auth/connections/<名前>/start?use=login&redirect_after=… }`
  - Firebase: `{ name, label(ブランド名 Google・Yahoo! JAPAN・Facebook・X), kind: "firebase", href: /signup/oauth?provider=…&returnTo=…, providerType }`
  - 設定の揃わない項目は黙って出さない(秘密が無い = 切、同じ名前の Firebase の入口にも落とさない)。項目でも Firebase の名前でもない名前は出さず、プロセスで 1 度だけ `console.warn`(打ち間違い)
  - 「〜でログインする」の文は画面が組み立てる(label はブランド名だけ)
- Firebase の入口の進め方 `authConfig.oauthFlow`: `redirect`(既定。画面は href へ移り、戻りは `/signup/oauth` の `useOAuthSignupFlow`)/ `popup`(画面はボタンで小窓。部品 `LoginEntries` は公開 hook `useLoginEntryActions` を呼び、その中が `useFirebaseOAuthLogin().loginWithPopup(providerType)` と遷移の守りを持つ。API.md「OAuth の登録・ログイン」)。Firebase の OAuth の入口と一緒にシート 02 で退役する
- fork の移行(旧 `thirdPartyProviders`・Extra の `oauthFlow`): `.notices/20261130-133000-fork-entry.login-entries.mjs`(区切り fork-entry の notice が名指す)

### 新しい認証手段(身元の確認 → createWithIdentity → bindVerifiedIdentity → establishSession)

connectionProviders の項目で足せない方法(認可コードの流れでない物)を fork が route ごと足すときの組み方。口の契約は `API.md`。

```ts
// ① 身元の確認（fork の物: OAuth のコードの交換・id token の検証など）
const { providerUid, displayName, issuer, authTime } = await verifyWithProvider(request);

// ② 利用者を引く・作る（API.md「身元の公開の口」。issuer = 検証したトークンの iss をそのまま、iss の無い手段は項目が宣言した固定の文字列。
//    "line:" のような短い名前は作らない。providerType は渡さない）
const { user, isNewUser } = await createWithIdentity({
  identity: { issuer, subject: providerUid },
  displayName,
  ip,
});

// ③ 確かめた身元を利用者に結ぶ（同じ身元で引く）
const identity = await bindVerifiedIdentity({ accountId: providerUid, email: null, phoneNumber: null, authTime, issuer, method: "oauth" });
if (!identity) throw new DomainError("ユーザー情報が見つかりません", { status: 404 });

// ④ セッションを出す（上の「セッションを出す」）
const response = NextResponse.json({ ok: true, isNewUser });
await establishSession({ cookies: response.cookies, identity, ip });
return response;
```

- 引く・絞る(`findByIdentity`・`listByIssuer`・`bindVerifiedIdentity`)は身元の表 `auth_identities` を読む。作り手は同じ取引で身元の行と用途 login の許可を書く(`createWithIdentity`・仮登録・管理画面の作成の `userProviderAccount` の settle、`identity/linkLoginIdentity.ts`)
- 古い列を書く作り手のための読み替え(行の provider_type)は `services/server/identity/issuerReading.ts`(02-10 で消える)。発行元と subject だけから作れるのは LINE の身元だけ(ほかは 500、呼び手は `canCreateFromIssuer` で先に分ける)
- 退会者(`withdrawn`)の既定は上流の再登録の規則(`createWithIdentity` が `active` に戻し、監査 `user.rejoined`)。断る fork は ② の前に `findByIdentity({ issuer, subject })` で状態を見て、自分のエラーを返す
- 作成の監査は口の `user.registered` / `user.rejoined`
- 招待コード・流入の記録・プロフィールは ② の後に fork の呼び手が行う

### クライアント側

- クライアントは `useAuthSession()` → `{ user, isAuthenticated, refreshSession }`(user が null = 未ログイン)。`refreshSession` は `GET /api/auth/session` を叩いて Context を更新(失敗時は user=null)
  - 渡し方: root の `AuthSessionProvider`(server)は Cookie を待たず、セッションの利用者の promise を `AuthSessionClientProvider` へ渡す。`useAuthSession` がその promise を `use` で読む(解けるまで一番近い Suspense で待つ。Provider と children は待たない)
  - `refreshSession` が決めた値は Provider の寿命の間 promise より優先する(ログイン・ログアウトの直後に、進行中の古い promise の値へ戻らない)
  - Firebase Auth の同期と DAU の記録は Provider の中の何も描かない子(`<Suspense fallback={null}>` の内側)が行う
  - Context(`AuthSessionContext`)を直に組むのはテストの道具だけ: 値は `{ userPromise, override: { user }, refreshSession }`(override で読ませると止まらない)
- ログアウト: `useLogout` → `services/client/logout.ts` → `POST /api/auth/logout`(Cookie 削除)
- 利用者が替わる所(ログアウト・ログインの成功・登録の完了・外部ログインの登録済みのログイン・デモのログイン)の移りはページの読み直し(`reloadTo`、`@/lib/url`。D139): SWR・隠れた画面・全体の store・上書きを 1 回で捨て、前の人の値を残さない。client の遷移(router)では残る。`useLogout` の `skipRedirect` を使う呼び手は自分で読み直す
  - 移る前のトーストは読み直しで消える: ログインの後の知らせは session を作る要求に名前(`announce`、`constants/loginAnnouncement.ts`)を送り、route が `src/lib/toast` の redirect の cookie を積んで読み直しの後に出す(上流: 外部ログインの登録済みの `alreadyRegistered`)
- パスワード再設定メール: `useForgotPassword` → `services/client/forgotPassword.ts`(`sendPasswordResetEmail`)→ `POST /api/auth/forgot-password`
- 管理者による利用者のパスワード設定: `useSetAccountPassword` → `services/client/setAccountPassword.ts` → `POST /api/admin/user/[userId]/password`(サーバーは `services/server/setAccountPassword.ts`: 保存先の振り分けとセッション失効)。user の更新(`update`)はパスワードを受けない
- 管理者が見る利用者の資格の要約: `useAdminCredentialSummary(userId)` → `services/client/adminCredentialSummary.ts` → `GET /api/admin/user/[userId]/credentials`(管理のユーザー管理モーダルの認証のタブがパスワードの欄を `hasPassword` で出し分ける)
- 利用者のログイン(`/login`): セクションコンテナ `UserLogin` = 外部ログインの失敗の知らせ `LoginErrorMessage`(`?login_error=<code>` を loader が検めて渡す、コードごとの決まった文言)+ メールのフォームの部品 `UserLoginEmailForm` + 外部のログインの入口 `LoginEntries` + 新規登録へのリンク。入口は loader が `listLoginEntries(connectionProviderRegistry, { redirectTo })` で作り props `loginEntries` で渡す(`/signup`・`/entry` も同じ。既定の設定 `loginEntries: []` では何も出ない)。Firebase の入口は `oauthFlow` が redirect なら `/signup/oauth`、popup なら小窓で済ませる。手段を替える fork は自分の Screen(`_components/`)で `UserLoginEmailForm`(入口 `@/domains/core/auth/components/UserLogin`)と自分の手段を並べる(フォームを写さない。部品の中身は `API.md`「ログイン form」)
- 管理者ログイン: `AdminLogin` + `useAdminLogin` → `POST /api/auth/local/login`(`ownPasswordRoleCategories` の区分のみ、既定 admin、失敗は `loginAudit` で記録・ロックアウト判定)
- 登録まわりの失敗の記録: メールリンク・先行登録リンク・本登録・パスワード再設定の失敗は `signupAudit.recordSignupFailure` が理由つきで audit_logs に残す(`auth.signup.failed` / `auth.password_reset.failed`、流れと理由 = `constants/signupFailure.ts`、`loginAudit` と同じ形・個人情報の方針・保持 90 日・bestEffort)。黙った止め(使い捨てメール・Hide My Email)も記録し、利用者への答えは変えない
- 画面を作り替える fork は同じルートの `_components/` の Screen で公開 hook を呼び、返る `form` を `AppForm` + 任意の markup(`FieldRenderer` 等)で描く(hook の契約は `API.md`)

## API

- 公開の口(新しい認証手段)と公開 hook の契約: `API.md`(この README の API を分けた文書)
- 外部の提供元: `GET /api/auth/connections/[provider]/start`・`GET /api/auth/connections/[provider]/callback`(Usage「外部の提供元のつながり」)
- `POST /api/auth/send-email-link`・`/pre-register`・`/register`・`/send-early-registration-link`・`/forgot-password`・`/firebase/login`・`/local/login`・`/logout`・`/firebase-token`・`/account-exists`・`/email-exists`・`/verify-password`、`GET /api/auth/session`(確認と再発行)

### システムの連絡(メール)

認証のメールは連絡の定義(`plugs/messages/<名前>.ts`、鍵 `auth.<名前>`)で、送る口 `messagingService.sendMessage` が送る(仕組み: src/domains/core/messaging/services/server/sendMessage/README.md・src/lib/messaging/README.md)。

| 鍵 | 送り手 | 宛先 | 扱い |
| --- | --- | --- | --- |
| `auth.verification` | `sendSignInLink`（`POST /api/auth/send-email-link`） | 入力のアドレス | required・リンクは `secretVar` |
| `auth.earlyRegistration` | `sendEarlyRegistrationLink`（`POST /api/auth/send-early-registration-link`） | 入力のアドレス | required・リンクは `secretVar` |
| `auth.passwordReset` | `sendPasswordResetLink`（`POST /api/auth/forgot-password`。Firebase に無いアドレスは送らずに返す） | 入力のアドレス | required・リンクは `secretVar` |
| `auth.emailChange` | `sendEmailChangeLink`（`POST /api/me/email/send-verification`） | 新しいアドレス | required・リンクは `secretVar` |
| `auth.accountLocked` | `localLogin`（永続ロックの時。送りっぱなし、失敗は warn だけ） | 利用者（`users.email`） | 取引の連絡・`record: "meta"`（IP を残さない） |
| `auth.loginAdded` | `addConnectionUse`（用途 login を新しく足した時。送りっぱなし、失敗は warn だけ） | 利用者（メールのある人だけ） | セキュリティの知らせ・`record: "meta"` |

- required の 4 本は要求の中で短く送り直し、メールの配達が `sent` でなければ(失敗・不明・宛先の停止)DomainError(500)「…の送信に失敗しました: <理由>」(`sendMailMessage.ts`)
- 見た目はレイアウト(`src/domains/core/messaging/plugs/messagingLayouts/`、欄は意味で名づけ)
  - リンクの 4 本 = レイアウト `link`(認証のリンク): `heading` → `received` 受付の文 → `buttonGuide` → ボタン(`button`)→ `urlGuide` → ボタンの URL をそのまま出す → `footer`
  - `accountLocked`・`loginAdded` = レイアウト `alert`(セキュリティの警告): `heading` → `explanation` → 情報の箱(`details` = 発生時刻・アクセス元 IP。値が空の行は出さない)→ `notYou`・`ifYou`(最初の行を太字)→ `footer`

## Extension

- 設定: 持ち主 `config.ts`(既定・型 `AuthOverride`・合成 `authConfig`)、上書き `src/config/domains/auth.config.ts`(値はリテラル、fork 独自の鍵は上書きの `export type Extra`)。鍵: `loginEntries`(ログインの入口の並び、既定 `[]`。Usage「ログインの入口」)・`oauthFlow`(Firebase の OAuth の入口の進め方 `redirect` | `popup`、既定 `redirect`。シート 02 で退役)・`signup`(遷移先・進捗の表示・パスワード入力のモード・ロール選択・メール認証後の動作・Hide My Email の扱い)・`ownPasswordRoleCategories`(自前のパスワードで入れるロールの区分、既定 `["admin"]` = 管理者だけ)・`sameEmailPolicy`(外部ログインの身元を別の利用者が持っていた時: `separate` | `guide` | `ask`、既定 `guide`。`ask` は今は `guide` と同じで、同じメールの扱いの画面ができた時に同じ値を読む)・`loginMethodWithdrawn`(外部ログインで退会済みの利用者が戻った時: `rejoin` | `refuse`、既定 `rejoin`)・`loginMethodDisplayNames`(外部ログインで作った利用者の表示名、鍵 = 方法の名前、既定 `{}`)・`connections`(外部の提供元 × 用途の入切と求める情報 `{ [提供元]: { [用途]: { enabled, info? } } }`、書いていない組は閉。既定 line の login・notify と google の login と x の api が開、x の login は閉。鍵の揃わない提供元は項目の isConfigured が隠す。鍵・秘密は env)・`rateLimitWarning`(重複登録の警告の文言)
- ほかの置き場: サインアップの入切 = 門番の規則 `signup`・mode = `user/config.ts` の `signupMode`・セッション Cookie = `lib/jwt`・メールチェック = `lib/spamGuard`
- メールの見た目を替える fork はレイアウトの描き方の `.replace`、文言は上書きの `values`
- 登録の後の処理は milestone の定義(`user_registered`)を置く(Usage「登録フロー」)
- 外部の提供元を足す: lib の `plugs/connectionProviders/<名前>.ts`(`src/lib/authBackend/README.md` Extension)と設定 `connections` の組。auth の側は何も足さない
- 外部の id の持ち主(受け口 `externalIdOwners`、0 個以上、`<ドメイン>/plugs/externalIdOwners/<名前>.ts` の `export const owner: ExternalIdOwner`、型は `@/domains/core/auth/types`、置いたら `pnpm generate extensions`)
  - 項目 = `{ issuer, ownerOf(subject) → users.id | null }`。外部の id(発行元の字面と subject)を連携などで持つ利用者を答える(auth は提供元の名前と持ち主の表を持たない)
  - 走る所: 外部ログインの戻りで、身元で引ける利用者が居ない時だけ、作る前に 1 回(読むだけ、TX の外)。発行元の合う項目に順に聞き、最初の答え。答えがあれば設定 `sameEmailPolicy` が決める
  - 門番で閉じたドメインの項目は外す(読み手 `services/server/connections/externalIdOwner.ts`)。上流の項目: userLineProfile の `line`(LINE の id を `user_line_profiles` から)
- 用途(受け口 `connectionUses`、0 個以上、`<ドメイン>/plugs/connectionUses/<名前>.ts` の `export const use: ConnectionUseItem`、型は `@/domains/core/auth/types`、名前 = ファイル名、置いたら `pnpm generate extensions`)
  - 項目 = `{ name, infoAsked, keyStorage(鍵の枠の名前の並び | "none"), perPersonLimit?, requests?, granted(ctx, tx), removed(ctx, reason, tx) }`。用途の概念を持つドメインに置く。上流: `login`(auth)・`notify`(messaging、1 人 1 つ)・`api`(userXProfile、鍵の枠 `oauth2`、1 人 1 つ)
  - 提供元 × 用途の要求(範囲・提供元の値)を作るのは片方だけ: 提供元の項目の `uses` に並ぶ組は提供元の `buildRequest`、並ばない提供元との組は用途の `requests[提供元]`。両方・どちらも無い enabled の組は読み手が投げる
  - `granted` / `removed` はつなぐ道(`addConnectionUse`・新しい利用者のログイン)・外す道(`removeConnectionUse`)の本体の取引の中で走る(外への副作用は `enqueueOutbox(tx, …)` だけ)。上流の 3 つは今は何もしない
  - `keyStorage` と `perPersonLimit` は足す道が守る(Usage「外部の提供元のつながり」)
  - 読み手: `connectionCatalogOf(providers)`(`services/server/connections`、提供元は呼び手が `connectionProviderRegistry.list()` を渡す)→ 使える組(提供元が出せる・設定が enabled・用途のドメインが開いている)と要求・求める情報。再認証の欄は持たない
- 提供元の出来事(受け口 `connectionEvents`、0 個以上、`<ドメイン>/plugs/connectionEvents/<名前>.ts` の `export const item: ConnectionEventHandler`、型は `@/domains/core/auth/types`、置いたら `pnpm generate extensions`)
  - 項目 = `{ provider, kinds, handle(ctx, tx) }`。`ctx` = `{ provider, event(ConnectionEvent: issuer・subject・eventId・kind・occurredAt・payload = 提供元の形のまま), identity({ id, userId, issuer, subject } | null), userId, receiptId }`。出来事の概念を持つドメインに置く
  - 走る所: 受け口・後で流す側の取引の中(Usage「提供元の出来事」)。外への副作用は `enqueueOutbox(tx, …)` だけ(取引が戻ると流し直されるため直に送らない)。門番で閉じたドメインの項目は外す
  - 上流の項目: `lineFriendStatus`(LINE の follow・unfollow → 通知の許可 `notify` の `provider_state` = `{ friend, changedAt }`。許可が無ければ何もしない)
- 身元の節目(受け口 `identityLifecycle`、0 個以上、`<ドメイン>/plugs/identityLifecycle/<名前>.ts` の `export const item: IdentityLifecycleItem`、型は `@/domains/core/auth/types`、置いたら `pnpm generate extensions`)
  - 節目: `linked`(身元を利用者に結んだ後)・`unlinked`(外した後)。出来事 = `{ userId, isDemo, issuer, subject }`
  - 段: `tx`(同じ TX の中。外部への副作用は `enqueueOutbox` に積むだけ)・`afterCommit`(一番外のコミットの後、tx なし、失敗は記録して続ける)。`required` 既定 true(投げれば TX ごと戻る)、false は項目ごとの savepoint で失敗はそこだけ戻す。`enabled` で閉じる(門番は掛けない)。形は user の `userLifecycle` と同じで、TX と afterCommit の順番待ちも共有する(`withUserLifecycleTransaction`)
  - 走る所: `linked` = `createWithIdentity` の `identity` の枝で利用者を新しく作った時(同じ TX。提供元のログインの新規もここ)。`unlinked` は走らない(この受け口は order 25 で用途の項目の `granted` / `removed` と出来事の受け口に置き換わる)
  - 走らせ手: `runIdentityLifecycle(milestone, event, tx?)`(`services/server/identity`)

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

- DB の値 `SessionDbValues`(userId・role・status・isDemo・name): リクエストごとに DB から読む。クレームの role 等は信用しない。`SessionUser` はこれと同じ(02-5 で古い列 `providerType` / `providerUid` を外した。前のトークンのその欄は読む時に落とす)
- 運ぶ値 `SessionCarried`(発行の時に分かった事実。読むのは `getSessionCarried()`、`services/server/session/getSessionUser.ts`):
  - `auth_time` = 認証した時刻(秒)→ `authTime`
  - `amr` = 手段の短い名前の配列 → `methods`。語彙は lib/authBackend の `AUTH_METHODS`: `pwd`(パスワード)・`link`(メールのリンク)・`sms`(電話の確認コード)・`oauth`(外部の提供元)・`token`(発行済みのトークン)
  - `idn` = `{ iss, sub }` → `identity { issuer, subject }` = 身元の一意の鍵(D4)。iss は検証したトークンの iss をそのまま(Firebase = `https://securetoken.google.com/<projectId>`)、自前 = 予約の `"local"`(`LOCAL_AUTH_ISSUER`)、iss の無い手段 = 項目が宣言した固定の文字列。`firebase:` / `line:` のような短い名前は作らない
- 発行する道ごとの値: Firebase のログイン・本登録 = 照合した ID トークンの時刻・手段(sign_in_provider から)・身元(`carriedOfVerifiedCredential`)| 自前のログイン = 今・`pwd`・`local` + provider_uid | デモ = 何も運ばない(`UNKNOWN_CARRIED`、身元の証しが無い)| 身元の無い道(デモ・システムの信頼)は `idn` を載せない
- 強さ不明: 新しいクレームの無いトークン(この形より前に出した物・デモ)も受ける。ログインとしては有効で、運ぶ値は `authTime: null`・手段なし・身元なし。段上げ(step-up)の条件は満たさない(K3 まで)。ローリングの再発行(`refreshSession(cookies, { user, carried })`)・復帰の後の出し直し(`refreshSessionForUser(cookies, user)`、route は行を渡すだけ)は旧トークンの運ぶ値をそのまま写す(強さ不明は強さ不明のまま、時刻・手段を作らない)

### セッションを出す口

- 受けるのは `BoundIdentity` だけ(作り手 2 つの外の物は 500。失効の境目の比べを飛ばした利用者ではセッションを出せない)
- 順番: ① 状態の分岐 `assertSessionStatus`(`security_locked` / `pending` / `withdrawn` は 403、`inactive` は `requiresReactivation: true`、`suspended` / `banned` はセッションを出して画面が `/restricted` へ)→ ② `userService.updateLastAuthenticated`(最終ログイン・`metadata.loginHistory`・`user_login_events`・ロックアウトの数の解除)→ ③ `issueSessionToken(user, carried, options?)`(`SessionUser` を組み立てて、運ぶ値のクレームと一緒に署名。既定の maxAge は `isDemo` でデモの短い時間 / 通常)→ ④ `issueSessionCookie`
- 拒否(403)なら何も書かない(最終ログインも Cookie も)。Cookie は分岐を通った後でしか出ないので迂回できない
- 退会者(`withdrawn`)は 403 = 上流の既定(戻るには仮登録 → 本登録の再登録の道)
- 上流のログイン(`firebaseSession`・`registration`・`localLogin`)は `bindVerifiedIdentity` で結んだ身元から、デモ(`demoLogin`)は `trustSystemIdentity` から、`issueBoundSessionToken(identity, { maxAge? })`(route が Cookie を書く形のため、route と service の戻り値は変えていない)。仮登録(`preRegister`、メールのリンクの道も)もセッションは出さないが `bindVerifiedIdentity` を通る(居る行の失効の境目より前の認証は 401)。署名の部品 `issueSessionToken` を呼ぶのは `establishSession.ts` と出し直しの `refreshSession` だけ。ローカルログインの状態の分岐は失敗の記録とロックアウトを伴う別の物
- メール / OAuth のログイン(`createFirebaseSession`)も最終ログインの更新は `updateLastAuthenticated`(`user_login_events` に行が残り、成功でパスワードのロックアウトの数が消える)

### 資格の操作の照合

- ②と③の間で止まった意図(`pending` のまま 15 分)は cron `auth-intent-reconcile`(15 分ごと、締切つきの束 `runBudgetedBatches`)が提供元と DB を見比べて閉じる。DB が正(`services/server/credentials/reconcile.ts`)
- `create_account`: その id を持つ users の行が在れば `done`、無ければ提供元のアカウントを消して `compensated`(id を足す前に止まった意図は目標のメールで提供元を引く)
- `set_login_email` / `set_login_phone`: 提供元をその利用者の DB の値にして `done`(行が無ければ `failed`)| `set_password`: DB に見比べる値が無いので `failed`
- 1 件の失敗は記録して次へ(その意図は `pending` のまま次の回に拾う)
- 閉じた意図は作ってから 30 日で増設点 expiryRules の項目 `plugs/expiryRules/authIntentsPrune.ts`(`pii: true`、cron `expiry-prune`)が消す

### 身元と用途の表(02-4 で置き、02-5 からログインの道が読み書きする)

列・鍵は各登録の `entities/<登録名>/drizzle.ts` の頭の説明。どれも uuid の主キー(提供元の情報だけ (identity_id, item) の複合)と timestamptz:

- `auth_identities`(authIdentity): 利用者 × 身元 (issuer, subject)。一意 (issuer, subject)、利用者に 0..n。メール・表示名は持たない
- `auth_password_credentials`(authPasswordCredential): 身元 "local" 1 つに 1 行のハッシュ(`hash_method` scrypt | firebase-scrypt)と一時のロックの 3 列(users から 02-9 で移る)
- `auth_use_grants`(authUseGrant): 身元 × 用途(login・notify・API …)の許可。一意 (identity_id, use)
- `auth_provider_keys`(authProviderKey): 身元 × 鍵の枠のトークン。値は `@/lib/crypto` の暗号だけを通す。一意 (identity_id, slot)
- `auth_provider_infos`(authProviderInfo): 身元 × 項目の名前の値(jsonb)。メール・画像は入れない
- `auth_registration_tickets`(authRegistrationTicket): 登録の券(値はハッシュだけ、users への FK なし)。期限切れは expiryRules の項目 `registrationTicketsPrune`(`pii: true`)が消す
- `auth_verification_links`(authVerificationLink): 確かめのリンク(signup | reset | email_change、値はハッシュだけ、1 回だけ)。期限切れは使った行も expiryRules の項目 `verificationLinksPrune`(`pii: true`)が消す
- 埋め戻しと確認(`services/server/identity/backfill/`、02-4 の骨):
  - 埋め戻し: users → 身元 + 用途 login(local のハッシュとロックの 3 列 → パスワードの資格、scrypt)。Firebase の google.com の利用者は口 auth の `getAccount` の `linkedProviders`(providerData の rawId)で Google の身元(`https://accounts.google.com`)+ login も(D102。Firebase の身元とその login も残す)。`user_line_profiles` → LINE の身元 + notify + 情報 name、`user_x_profiles` → X の身元(`https://x.com`)+ api(scope)+ 鍵の枠 oauth2(暗号のまま)+ 情報 name・preferred_username
  - 身元を作らない行: デモ(`is_demo`・custom)・シミュレーター(provider_uid `simulator:…`)
  - 何度流しても同じ(一意の鍵で ON CONFLICT DO NOTHING)。締切つきの束で、止まれば incomplete(同じ命令で続きから)。表の無い閉じたドメインの段は飛ばす
  - 確認(読むだけ): 身元の漏れ・パスワードの資格の漏れ・Google / LINE / X の漏れ・同じ身元を別の利用者が持つ行・正規化したメールのぶつかり(管理者 × 一般の組の数、D95)・切り替えの表のトリガー。1 件でもあれば一覧を出して止める
  - 移行 `auth:identity-backfill`・`auth:identity-check`(notice `20261203-151500-tables-backfill`)。メンテの厳しい段では書けない(`pnpm task` が本体を凍結の範囲で走らせる)
- 切り替えの命令 `pnpm task auth:switch`(`services/server/identity/switchCommand.ts`、D61 (2)): 厳しい段でも書いてよいただ 1 つのタスク。`allowFrozenWrites("switch-command")` を取引の外で開き、埋め戻し → 確認。02-9 が段を上げる・待つ・バックアップ・段を戻す・成功の記録(D103)を足す
- 動いている間の読み書きはただ 1 か所 `services/server/connections/store.ts`(身元を結ぶ・別の利用者の身元は 409・許可・鍵(暗号)・情報の入れ物(届いた項目だけ、項目ごとの写した時刻)・鍵の取り消しの印)
- 埋め戻しの LINE の身元の発行元は LINE の項目と同じ `lineIssuer()`(提供者の範囲つき、env `LINE_PROVIDER_ID`。無ければ LINE の段は止まり、users の line の行は作れない行に数える)
- 動いている DB は、02-5 のコードの前に埋め戻しを流しておく(身元の行の無い利用者はログインで居ない扱い)
- アプリ全体の読み手の切り替えは 02-9、users の古い列(`provider_type`・`provider_uid`・`local_password`・ロックの列)を消すのは 02-10

### 宣伝の同意

- `marketingConsent` = `false`: 宣伝の種別まるごとの停止の行(kind `promotion`、`'*'` `'*'`)を source `signup` で書く(fork が後から足す宣伝のカテゴリーにも効く)
- `true`: 同じ登録の前の失敗した試みが残したその行を消す(有効化の前の利用者にほかの好みの行は無い)| 省略 = 何もしない
- 書くのは有効化(`registerFromAuth`)の前に仮登録の id で、書けなければ投げる(有効化していないので登録はやり直せる)
- 中身は `services/server/marketingConsent.ts` → messaging の `setMessagePreference(userId, { kind, optedOut }, { source })`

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

## Verification

- サーバー(セッション・失効の境目・establishSession・Firebase なしの管理者ログイン): `pnpm test src/domains/core/auth/services/server`(全体は `pnpm test src/domains/core/auth/`)
- 資格の操作の 3 段と受け口 userProviderAccount の項目: `pnpm test src/domains/core/auth/services/server/identity/identityServices.test.ts src/domains/core/auth/services/server/setAccountPassword.test.ts` | 照合: `pnpm test src/domains/core/auth/services/server/credentials/reconcile.test.ts`
- 提供元 × 用途の組(偽物と、上流の提供元・用途・設定の本物の一覧): `pnpm test src/domains/core/auth/services/server/connections/catalog.test.ts`
- 提供元の流れ(開始・戻り・ログイン・用途を足す・外す・外部の id の持ち主)と鍵の取り消し: `pnpm test src/domains/core/auth/services/server/connections src/domains/core/auth/plugs/outboxHandlers`
- 提供元の出来事(受け口・処理・後で流す・LINE の友だちの状態): `pnpm test src/domains/core/auth/services/server/connections/events`
- 身元で結ぶ(身元の表・login の許可・失効の境目): `pnpm test src/domains/core/auth/services/server/identity/bindVerifiedIdentity.test.ts`
- 公開 hook と送信の流れ: `pnpm test src/domains/core/auth/hooks/`
- 連絡の件名と見える文面: `pnpm test src/domains/core/auth/messages`
- 置き場所の検査: `pnpm test eslint-rules/page-authz.test.mjs`

## Related

- [user ドメイン](../user/README.md) — users テーブル、ステータス、ロール、表示名、ステータス履歴
- [lib/jwt](../../../lib/jwt/README.md) — JWT 署名・検証の汎用ラッパー
- [lib/routeFactory](../../../lib/routeFactory/README.md) — API ルートの認可
- [lib/screens](../../../lib/screens/README.md) — page / Screen / loader 構造
- [referral](../referral/README.md) / [userAcquisition](../userAcquisition/README.md) — 招待コード・流入経路
- [lib/authBackend](../../../lib/authBackend/README.md) — 認証の口(提供元の操作、選ぶ点 auth)
- [lib/firebase](../../../lib/firebase/README.md) — Firebase 設定・未設定モード
- [phoneVerification](../phoneVerification/README.md) — SMS 認証(電話番号の認証)(部品・hook・API `/api/phone-verification/*`)
