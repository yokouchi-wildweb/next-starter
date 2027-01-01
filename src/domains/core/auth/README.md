# auth ドメイン

## Overview

認証(誰であるか)とセッション、ページ / API の認可ガードを担う core ドメイン。ユーザー属性・ステータス・ロールの定義は [user ドメイン](../user/README.md) の責務で、auth はそれを「ログイン・登録・セッション・ガード」の文脈で使う。

- 置き場: サーバーの処理 `services/server/`(セッション `session/`・ページの守りに渡す部品 `authorization.ts`・API の Factory に渡す部品 `apiAccess.ts`・強制失効・登録の流れ `signup/`(券・本登録の送信)・確かめのリンク `verificationLinks/`・ログイン・認証のメール)| `/api/auth/*` を呼ぶ ClientService `services/client/` | 公開 hook `hooks/` | 部品 `components/`(SMS 認証の部品は core/phoneVerification、デモのログインは core/demo)| 連絡の定義 `plugs/messages/` | API の Factory の利用者の束 `plugs/routeFactoryUser/session.ts`(点 routeFactoryUser の上流の項目、1 行スイッチ。既定 `session.default.ts`、fork は差替点 `authRouteFactoryUser` で替える)| ページの守りの利用者の束 `plugs/pageGuardUser/session.ts`(点 pageGuardUser の上流の項目、1 行スイッチ。既定 `session.default.ts`、fork は差替点 `authPageGuardUser` で替える)
- 文書の分け方: 口の契約・形・誤りのコードは `API.md`、仕組み(セッション・クレーム・身元と用途の表・ページの認可・置き場所の検査)は `Internals.md`
- 提供元のアカウントへの副作用は節目の tx の段で送り箱に積むだけ(取引の中で提供元を呼ばない。どの場面の tx の段でも `getAuthOperations` を呼ぶと `ProviderCallInSceneTxError`、`authPort.ts`): 項目 `plugs/userLifecycle/providerAccount.ts` が hardDeleting で `auth.deleteAccount`(行が消える前に読んだ id)、`plugs/userLifecycle/sessionInvalidation.ts` が banned / security_locked / withdrawn で `auth.revokeSessions`、banned で `auth.disableAccount`(true)、banned → active で `auth.disableAccount`(false)。処理の項目は `plugs/outboxHandlers/`(在らないアカウントは成功 = 何度届いても同じ)。積むのは選んだ実装のアカウントを持つ利用者だけ(身元の表の `providerAccountOf`、API.md「利用者のアカウントの読み口」)。
  - カスタムトークンのアカウント(Firebase の uid = users.id。`createFirebaseToken`・`localLogin` が、チャットと既定の Firebase アプリのサインインの写しのために発行): 物理削除の hardDeleting で同じ項目が `auth.deleteCustomTokenAccount` も積む。条件は発行と同じ(Firebase の鍵がある = `customTokenAccountsExist`、選んだ実装に依らない。uid は本人の id なので共有の守りは通さない)。在らなくても成功。送り箱が閉じている(開く条件は変えていない: 自前の認証で Firebase の鍵だけある fork)時は積まずに警告を 1 行残し、物理削除は止めない(アカウントは残る)
    - Firebase の鍵はあるが Firebase Auth を一度も用意していないプロジェクトでは、`auth/configuration-not-found` を「消す物が無い」として警告つきの済みにする(公式の説明は無く、実物の応答で見た)。この仕事だけの扱いで、ほかの仕事は誤りのまま
  - 以前の Firebase のアカウント(口 auth を firebase から local に移した人): 物理削除の hardDeleting で同じ項目が `auth.deleteFormerAccount` を積む。口が local で、前の Firebase の鍵と projectId が設定に残っている間だけ(鍵を先に外すと、消した人の古いアカウントは Firebase に残る)
    - uid は行が消える前に身元の行から読む。退会・論理削除の人も。物理削除の取引が戻れば仕事も残らない
    - 積まない物: ほかのプロジェクトの発行元の身元 | uid = users.id の身元(カスタムトークンの仕事が消す)
    - 走る時に、まだ誰かのアカウントか(`isAppAccount`)を見て、そうなら消さずに 1 行残して済み。在らなくても済み、ほかの誤りは再試行と隔離
  - 後の 2 つを積めない時の警告は 1 つの形 `firebase accounts kept on hard delete`: `reason` = `outbox_closed`(送り箱が閉)か `firebase_not_configured`(以前の Firebase の身元を持つ人なのに鍵か projectId が無い)、`kinds` = 積めなかった仕事。誰の事かは書かない
- ログインの名前(メール)の提供元への書き込みは節目に無い: 書き換える user の書き手(`userService.update` / `updateSelf`、`confirmEmailChange` もこれを通る)が受け口 userProviderAccount の `setLoginEmail`(資格の操作の 3 段)を呼び、節目の TX で settle する。電話番号は提供元へ書かない(利用者の行だけが持つ)
- 送り箱は上流で既定の開(機能 outbox)。認証の口に firebase を選ぶと宣言の `requiresFeatures: ["outbox"]` で、閉じたままなら生成と検査が止まる。自前の local だけの fork は `src/config/featureGate/switches.config.ts` で閉じてよい
  - auth が送り箱を読むのは `services/server/outboxScope.ts` だけ(門番で確かめる: auth は常設、送り箱は閉じうる): 開 = `withOutbox`・`enqueueOutbox`(押すのは withOutbox のコミットの後か入口の合図、手で押さない)、閉 = ふつうの取引で回し、積むと `OutboxClosedError`(開く条件 D58 (5) が破れた設定 = 鍵を保存する用途を閉じた送り箱で使った)。節目の項目・つながりの道・セッションの失効はここから積む。処理の項目は道具を `ctx.requireDep(name)` で取る(送り箱の値を import しない)
- 提供元(口 auth、[lib/authBackend](../../../lib/authBackend/README.md))はサーバーのサービスから `services/server/authPort.ts` の `getAuthOperations(tx?)` だけで呼ぶ(選んだ実装に local の store `credentialStore.ts` を束ねた操作)。サービスは Firebase Admin を直に呼ばない。例外はカスタムトークン(`createFirebaseToken`・`localLogin`。チャットと既定の Firebase アプリのサインインの写しのため、口の外)
  - 運用のタスク `pnpm task auth:phone-provider-unlink`(`scripts/tasks/`)も Admin を直に呼ぶ: アプリの利用者のアカウントから電話番号を外す(前の番号は提供元に要らない)。旗なし = 試し走り、`-- --apply` = 本実行。出すのは件数だけで、何度でも打てる
    - 持ち主は同じ段階の DB に聞くので段階ごとに 1 回打つ。`notOurs` が多い時は、同じ Firebase を使う別の段階のアカウントのことがある
  - 運用のタスク `pnpm task auth:firebase-password-import`: Firebase のパスワードを自前の資格に持ち込む(本人は今のパスワードのまま自前のログインに入れる)。旗なし = 試し走り、`-- --apply` = 本実行。何度でも打てる。打つまでは何も変わらない(認証に firebase を選ぶ fork も)
    - 移す順の手順(鍵・試し走り・本実行・切り替え・戻り道): [Firebaseから自前のログインへの移行](../../../../docs/setup/Firebaseから自前のログインへの移行.md)
    - 終わりに日本語のまとめを出し、試し走りは次に打つ命令も出す(一番下の JSON の 1 行のすぐ上)。記録に残るのは件数だけ
    - `--show-ids` を足すと(試し走りでも本実行でも)、移さなかった人の `users.id` を理由ごとに画面だけに出す。自前のパスワードがもう在る人は出さない
    - 先に、プロジェクトのハッシュの鍵 4 つを env に入れる: `pnpm ops setup firebase-password-keys --env <段階>`。空・プロジェクトの物と違う・読む権限が無い時は、本実行は何も書かずに止まって直し方を言う(試し走りは同じ事を言って数え続ける)
    - 件数の意味・移さない理由・かかる時間は [Internals.md](Internals.md) の「Firebase のパスワードの持ち込み」
- 画面の側の提供元(口 auth の点 authClient、`@/lib/authBackend/client`)はフックから `services/client/authClientPort.ts` の `getAuthClientOperations()` だけで呼ぶ(選んだ実装に local の時のアプリのセッションの操作 = 自前のログイン `localLogin`・`logout` を束ねた操作。local のログインの応答は `AuthClientSignIn.app` で戻り、`requiresReactivation` をそこから読む)
  - 載せたフック: `useEmailPasswordLogin`・`useLogout`・`useChangeOwnPassword`(提供元が持つパスワードの確かめ直し)
  - 文言の表は提供元の誤りの名前で引く: 口の誤りは元の誤りを `cause` に持つので `providerErrorCode(error)` で読む。画面に出す HttpError は `toAuthHttpError`(cause のサーバーの文言を優先)
  - 直に呼ぶまま残す所(口の外): セッションの写しとしての Firebase のサインイン(`useAdminLogin`・`useFirebaseAuthSync`・chatRoom の `chatFirebase`。カスタムトークン、口の外)、デモの画面(Google のリダイレクト・ポップアップ)
  - local の store = 自前の身元とパスワードの資格(`credentialStore.ts`、API.md「利用者のアカウントの読み口」)。行を作る・消すのは口から扱わない(`AuthOperationUnsupportedError`)。自前のアカウントを作るのは資格の操作 `credentialOps.createAccount`: 同じメールは 409、何も書かずに id(新しい UUID = 自前の身元の subject)とパスワードのハッシュを返し、呼び手(本登録の送信・管理画面の作成)が利用者の行と同じ取引で自前の身元・用途 login の許可・パスワードの資格を書く(`identity/linkLoginIdentity.ts` の `linkCreatedAccount`。最初の管理者 `/admin/setup` も同じ形)
  - 口の誤りは各サービスが今までの DomainError(同じ文言・状態コード)に写す。未設定(`BackendNotConfiguredError` の子)は写さず素通し(`rethrowIfNotConfigured`)
- API ルートは `src/app/api/auth/**`、画面は `src/app/(user)/(auth)/**`(login / signup / logout / reactivate / restricted / password / email 等)と `src/app/admin/login/`

### アカウントとプロバイダ

- 1 メール 1 アカウント(D73): 同じメールアドレスの `users` 行は 1 つだけ(正規化した形の部分一意 `users_email_uq`、退会・論理削除の行も)。別の登録経路は同じ利用者に身元を足す
  - Gmail(gmail.com = googlemail.com)は点だけが違うアドレスも同じ人と見る(D178): 新規登録は「登録済み」、メールの変更はほかの人の物なら 409 `email_taken`(自分の点違いへは変えられる)。保存するアドレスと送り先は入力のまま。ログインと再設定は登録したアドレスとぴったり同じ入力だけ。前からある点違いの組はそのまま使える
- 利用者の識別キーは身元 `(issuer, subject)`(身元の表 `auth_identities`、Internals「身元と用途の表」。ログインの道は 02-5 からここを引く)。メールアドレスは識別キーではない
- 身元の種類(発行元): 選んだ口の実装のアカウント(Firebase = `https://securetoken.google.com/<projectId>`、subject = Firebase UID)・自前 `"local"`(自前のパスワードの人。口 auth が local なら新規登録・再設定・マイページの設定・管理画面の作成のどれでもでき、firebase なら管理者だけ。Firebase に依存せず、身元 "local" のパスワードの資格 `auth_password_credentials` で認証。ロックの数も資格の行、D97)
  - 自前の身元とパスワードは 1 人に 1 つ。口 auth を firebase から local に移すと、一般の利用者は再設定(か管理者の設定)で自前のパスワードを決めるまでメールとパスワードで入れない。答えの一覧は [Internals.md](Internals.md) の「以前の土台の人」
  - 外部の提供元(LINE・Google・X): 提供元の項目(lib authBackend の connectionProviders)の入口 `/api/auth/connections/<提供元>/start` から画面を移して入る(身元は `auth_identities`、Usage「外部の提供元のつながり」)。出すかと順は `authConfig.loginEntries`(Usage「ログインの入口」)
- 管理者と一般ユーザーは単一の `users` テーブル。区別は `role`(ロールカテゴリ admin / user)で、身元の種類とは独立
- スキーマの分担: user ドメインがユーザー属性のスキーマを持ち、auth はそれを拡張して認証文脈の検証(パスワード確認・認証情報の整合性など)を加える(`entities/schema.ts`)
- LINE / X をつなぐ道は、ほかの提供元と同じつながりの流れ(`/api/auth/connections/[provider]/start`・`/callback`、用途ごと: LINE は login・notify、X は login・api)だけ。X の API の用途の置き場は `userXProfile`(表なし)([lib/line](../../../lib/line/README.md) / [lib/x](../../../lib/x/README.md))

## Usage

### 登録の流れ(登録の券 → 本登録フォーム、auth.signupFlow)

どの入口(メールの確かめのリンク・外部の提供元・事前登録 `/entry`・招待)も同じ流れ: 本人確認 → 登録の券(httpOnly の Cookie、1 時間)→ 本登録フォーム → 送った時に初めて利用者を作る(仮の行 pending は作らない)。API・形・誤りのコードは [API.md](./API.md)「確かめのリンク・登録の券・メールの正規化・重複の確かめ」「登録の流れ」。

- 重複は 3 つの時点で確かめる: リンクを送る時・外部の提供元から戻った時・送信の時(最後は DB の unique、02-10)。当たれば当たった人の手段で案内(D86)
- 退会者が戻るのは登録の道だけ(D124): 本人確認の後の 1 か所の判断(設定 `withdrawn`: `rejoin` = 同じ users.id に戻す / `refuse` = 断る)。同じ受信箱(ぴったり同じ・Gmail の点違い)の本登録済みの人がほかに居れば、メールでも外部の身元でも戻さず `already_registered`。フォームは普通の本登録フォーム(名前の初期値も普通の登録と同じ、規約も取り直す)。退会者のログイン(メール + パスワード・外部の提供元の入口 login)は 403 `account_unavailable`「このアカウントは利用できません」(券もセッションも出さない)。退会は全部の端末のセッションを失効させ、同じ users.id に戻っても前のセッションは使えない。退会より前に開いた登録の券は 400 `ticket_invalid` で最初からやり直す
- 管理者が削除した(論理削除の)利用者のメール・身元の登録は断る(D122): 403 `email_unavailable`「このメールアドレスはご利用いただけません」+ 問い合わせの道(`withdrawnRefusal.contactPath`)。リンクを送る時・続ける時・外部の提供元の戻り・送信のどこでも。戻さず作り直さない
- サインアップの入切は門番の規則 `src/featureGate/rules/signup.ts`(閉で画面・API とも `/signup-closed` へ)、mode は `user/config.ts` の `signupMode`(`earlyRegistration` では `/signup` → `/entry`、送る口は同じで入口 `entry`)
- 管理画面からのユーザー作成は登録の流れを通らない(user ドメインの `services/server/creation/console/`)
- 招待コード・流入経路・登録の後の処理(milestone `user_registered`)は送信のコミットの後(失敗しても登録は止めない)→ [referral README](../referral/README.md#サインアップフロー統合)・[userAcquisition README](../userAcquisition/README.md)・[milestone README](../milestone/README.md#user_registered)
- 表示名の検証・一意性: `UserNameSchema` と `withUserNameGuard`(本登録の送信の user の書き手 `createSignupUser` で適用)→ [user README 表示名節](../user/README.md#表示名--ユーザー名バリデーションと一意性)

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

`services/server/identity`(入口 `index.ts`)。ログイン・本登録の送信・提供元の項目(connectionProviders)が全部通る 1 つの関数(D13)。身元の表で引き、用途 login の許可が無い身元は `LoginGrantMissingError`(403、D54 (5) D100)。

```ts
import { bindVerifiedIdentity } from "@/domains/core/auth/services/server/identity";
import { verifyPasswordIdToken } from "@/domains/core/auth/services/server/passwordIdToken";

const verified = await verifyPasswordIdToken(idToken); // 照合 + パスワードで入った証明(手段 pwd)だけ(401 は呼び手)
const identity = await bindVerifiedIdentity(verified);
if (!identity) throw new DomainError("ユーザー情報が見つかりません", { status: 404 }); // 居ない時の扱いは呼び手(404・400・作る)
```

- `bindVerifiedIdentity` は手段を見ない(運ぶだけ)。ログインに使ってよい手段かは呼び手が結ぶ前に確かめる。口の `verifyCredential` はどの手段のトークンも通すので、その結果をそのまま渡さない(選んだ実装の ID トークンは `verifyPasswordIdToken`)
- 利用者を引く(身元 = 照合した iss と accountId を `findByIdentity` で)→ 居なければ null → 居れば認証時刻 `authTime` と `sessions_invalidated_at` を比べる(境目があって前・無いなら 401「認証情報の検証に失敗しました」)→ `BoundIdentity { user, carried, trust: "verified" }`(user は users の行、carried は照合の資格の時刻・手段・身元)
- 状態の分岐はしない。セッションの分岐は `establishSession` の `assertSessionStatus`
- 本登録の送信は作った後に 1 回結ぶ(認証時刻 = 登録の券を開いた時刻 = 本人を確かめた時)
- 身元の証しの無い道(デモ)は `trustSystemIdentity(user, { reason: "demo" })`(`trust: "system"`、運ぶ値は 今・手段 `token`・身元なし)。足すときは `SystemTrustReason` に名前と理由を足す
- `BoundIdentity` は型の印とモジュールの中の印(WeakSet)の 2 重で、作り手 2 つの外では作れない(`isBoundIdentity`)

### 外部の提供元のつながり(lib authBackend の増設点 connectionProviders の項目 × 用途、auth.connectionFlows)

つながりは提供元ごとに 1 つ(D146): 利用者が選ぶのは『連携する / 解除』だけ。連携するとその提供元でプロジェクトが開いている用途(組の一覧 `connectionCatalogOf`: 設定 `connections` で enabled・用途の項目が開・提供元の鍵が揃う)が全部付き、解除で全部外れる。ログインも同じ流れ。許可は用途ごとのまま(`auth_use_grants`、用途の項目の `granted` / `removed`)で、付け外しを提供元の単位にまとめる。項目は提供元と話して身元を返すだけで、身元・許可・鍵・情報・セッションは auth が持つ(項目の作り方は `src/lib/authBackend/README.md` Extension、用途は Extension「用途」)。

- ルート: `GET /api/auth/connections/[provider]/start?intent=<login | signup>&redirect_after=<サイト内のパス>` → 提供元の認可の画面 → `GET /api/auth/connections/[provider]/callback`(`[provider]` = 項目のファイル名、知らない提供元・開いた用途の無い提供元は 404)。URL は `connectionStartUrl(provider, { redirectAfter?, intent? })`(`services/client/connectionStartUrl.ts`、純関数: 画面・loader・ほかのドメインの値が読む)。送り出すだけ(小窓は使わない)。どちらもメンテナンス中も通す。用途はクエリに無い(古い `use=` は読まない)
- 提供元の読み手はルートが `@/wiring/authBackend` の `connectionProviderRegistry` を読み、サービス(`services/server/connections`: `startConnection`・`completeConnection`)へ渡す(ドメインは wiring を読まない、D16)
- 頼む用途: セッションが無い = ログイン(開いた用途の全部。用途 login が閉なら 404)/ ログイン中 = 本人のその提供元の身元にまだ無い開いた用途だけ(身元が無ければ全部)。足りない物が無ければ提供元へ行かず `redirect_after` へ
- 1 回の許可の要求(`catalog.ts` の `requestOf`、D146 の委ねられた決め): 範囲 = 用途ごとの範囲の和(先に出た順)、提供元の値(LINE の `bot_prompt` など)= 鍵ごとに合わせる。同じ鍵に違う値を出す用途の組は、組の一覧を作る時に `ConnectionCatalogError` で止まる(プログラムか設定の誤り)。項目の `start.authorizationUrl` は合わせた要求をそのまま URL に載せ、`verify` は頼んだ用途の並び(`uses`)で読む物を決める(LINE は notify を頼めば友だちの状態、X は login でメール・api で鍵)
- 開始と戻りをつなぐ cookie(`connections/flow/flowState.ts`): 提供元ごとに 1 つ(`auth_connection_<名前>`、path は `/api/auth/connections/<名前>`、httpOnly・lax・600 秒)。中身は乱数の state・nonce・PKCE の code_verifier と、頼む用途の並び・種類・足す時に始めた利用者・戻り先。戻りで照らし、成功・失敗とも消す
- 提供元に渡す戻り先は `getAppBaseUrl()` + `/api/auth/connections/<名前>/callback`(Host ヘッダからは作らない)
- 戻りの順: state の照合 → 提供元の誤り・コード無し → 頼んだ用途の組が今も使えるか(閉じた用途は落とし、全部無ければ `not_available`)→ 足す時は今のセッションが始めた利用者のままか → 項目の `verify`(頼んだ用途つき)→ 身元の発行元が項目の `issuer` と同じか(違えば断る。自前の `"local"` を名乗る項目は 500)
- ログイン(`connections/login.ts`): 身元の表 `auth_identities` で (issuer, subject) を引く(Internals「身元と用途の表」)
  - 開始のクエリ `intent`(`login` 既定 | `signup` = 登録の画面の入口、流れの cookie が運ぶ): 退会者の身元に戻った時だけ分かれる。`login` = `account_unavailable`、`signup` = 登録の道。管理者が削除した利用者の身元・メール = `email_unavailable`
  - 居ない・古い仮の行・入口 signup の退会者: 利用者を作らず登録の券を開いて本登録フォームへ(`handToSignup`)。退会者は 1 か所の判断(`refuse` = `withdrawn`)、メールが無い = `email_required`(D75)、メールが本登録済みの人の物 = `already_registered`(クエリ `means`・`provider`。身元は入口 login の券に残し、ログインの後に `POST /api/me/connections/claim-ticket` が結ぶ: 券の頼んだ用途を全部付ける。退会者・古い仮の行の身元だった時は、身元がその行の物のままなので結べず 409 `held_by_other`、ログインはできる)。券は確かめたメール・身元と届いた情報(提供元の表示名 = 名前の初期値)・頼んだ用途・許した範囲・鍵(`@/lib/crypto` で暗号にしたまま、券の寿命の間だけ)・行き先 = 開始の `redirect_after`
  - 本登録の送信(`signup/externalGrants.ts`、D149): 券の頼んだ用途のうち今も開いた物を全部付ける(許可・鍵・情報の入れ物・新しい許可の `granted`。1 人の上限に達した用途は付けずに記録)
  - `bindVerifiedIdentity`(手段 `oauth`): 身元に用途 login の許可が無ければセッションを出さず `no_login_grant`(D54 (5) D100)
  - 居る利用者: 頼んだ用途の足りない分を足す(下の「つなぐ」と同じ 1 つの取引。1 人の上限などで足せなければ記録してログインは進める)→ `establishSession`
  - 認証時刻: 項目が返さなければコードを交換した時刻(提供元が今このブラウザにコードを出した = 利用者が今提供元を通った)
- つなぐ(`connections/addUse.ts` の `addConnectionUses`、D146 D112): 1 回の提供元の認証で頼んだ用途を全部足す(それがつなぐ操作そのもの。本人確認のやり直しの仕組みは無い)。1 つの取引で
  - 戻った身元は始めた利用者の物か、まだ誰の物でもない物だけ(別の利用者の物 = `held_by_other`)
  - 用途の `perPersonLimit`: その身元がまだ用途を持たず、利用者が上限まで持っていれば `limit_reached`(1 つでも断れば何も書かない)
  - 身元の行・用途ごとの許可(提供元が許した範囲・最後の認証の時刻)・鍵(用途の `keyStorage` の枠だけ、暗号にして)・情報の入れ物(用途の頼む項目の和)。新しい許可ごとに用途の項目の `granted` と監査 `auth.connection.granted`
  - 用途 login を新しく足したら、取引の後に知らせ `auth.loginAdded`(メールのある利用者だけ)
- 解除(`connections/removeUse.ts` の `removeConnection`、ルート `DELETE /api/me/connections/[provider]`): ログイン中のセッションだけで足りる。1 つの取引で、その提供元の身元の許可を全部外す
  - その身元が最後のログインの方法(ログインに使えるほかの身元が無い)なら外させない(409)。数えるのは login の許可を持つ身元で、自前のパスワードの身元も入る。口 auth を自前に移した後は、以前の土台(Firebase)の身元を数えない(もうログインできない)
  - 許可ごとに: 許可を消し、用途の項目の `removed`(理由 user | admin | provider | withdrawn)と監査 `auth.connection.removed`
  - 残る許可のどれも頼まない情報を消す。どれも指さない鍵は使えない印を付けて送り箱 `auth.revokeProviderKey` で提供元の側で取り消してから消す(取り消しの処理は入口の道具 `connectionProviders` を cron の outbox-dispatch から受ける。押す時は保留)
  - 許可も鍵も残らない身元の行を消す(本体 `removeGrantInTx` は退会の節目と共有)
- 閉じた提供元(設定で閉・鍵が無い)は一覧に行を出さない。前に付いた許可を消す仕組みも作らない(D150)
- 戻り先: 成功 = 開始の `redirect_after`(既定 `/`、休会中のログインは `/reactivate`)。失敗はログイン = `/login?login_error=<code>`(`invalid_state`・`provider_error`・`rejected`・`forbidden`・`withdrawn`・`account_unavailable`・`email_unavailable`・`no_login_grant`・`email_required`・`already_registered`・`failed`、始めた画面の行き先は `returnTo`)、足す = 戻り先に `?connection_error=<code>`(`invalid_state`・`provider_error`・`rejected`・`forbidden`・`held_by_other`・`limit_reached`・`not_available`・`failed`)。中身はサーバーの記録だけ

### 提供元の出来事(webhook、auth.connectionEvents、D54 (6) D61 (4))

- 受け口: `POST /api/webhook/[provider]`(`[provider]` = 提供元の項目の名前、LINE は `/api/webhook/line`)。ルートは `connectionProviderRegistry` を渡し `receiveConnectionEvents`(`services/server/connections/events`)を呼ぶ。メンテナンスはどの段でも受ける(`"always"`)
- 順: 項目の webhook を引く(`findWebhook`、無い・設定が揃わない = 404)→ 署名(通らない = 401)→ 出来事に解く(解けない = 400)→ 出来事ごとに受け取りの記録(providerEvent、provider = 項目の名前、payload = 解いた出来事。処理済みの重複は渡さない)→ 厳しい段は記録だけ / ほかは 1 つずつ処理
- 処理(`dispatch.ts`、providerEvent の `processReceipt` の中): 記録 1 行 = 1 つの取引。行を押さえ(受け口と後で流す側が 2 度処理しない)→ 主の身元を `auth_identities` の (issuer, subject) で引く → 提供元 × 種類の合う項目を並びの順に(身元が無くても呼ぶ)→ 処理済みの印
- 失敗: 項目が投げたら取引ごと戻り、取引の外で回数と誤りを数える。応答は 200 のまま。上限(`RECEIPT_MAX_ATTEMPTS`)に達した行は隔離(後で流さない、記録 1 行)
- 記録の provider = `connection:<提供元の項目>`。後で流す: providerEvent の cron `provider-event-replay` が auth の項目 `plugs/providerEventProcessors/connectionEvents.ts`(頭 `connection:`)で同じ処理を呼ぶ

### ログインの入口(loginEntries・listLoginEntries)

ログイン・サインアップの画面に出す外部ログインの入口は、今使えるログインの組(提供元 × 用途 login: 提供元の鍵が揃い、設定 `connections.<提供元>.login` が enabled で、用途 login の項目が開いている)から作る。

- 並び `authConfig.loginEntries`: `[]`(既定)= 使える組の全部を設定 `connections` の順に / 提供元の項目の名前(項目のファイル名、例 `line`)を並べたら、その名前だけをその順に
- 読み手 `listLoginEntries(registry, { redirectTo? })`(`services/server/loginEntries.ts`、loader が `@/wiring/authBackend` の `connectionProviderRegistry` を渡す)→ `LoginEntry[]` = `{ name, label(項目の label), href: connectionStartUrl(名前, { redirectAfter }) = /api/auth/connections/<名前>/start?redirect_after=…, inAppBrowserUsable }`
  - 使える組でない名前(鍵が無い・設定で閉じた)は黙って出さない。項目でない名前は出さず、プロセスで 1 度だけ `console.warn`(打ち間違い)
  - 「〜でログインする」の文は画面が組み立てる(label はブランド名だけ)
- 入り方は画面を移す方式だけ(開始の route → 提供元 → callback、D64 (1))
- アプリ内ブラウザ(D64): 案内の部品 `InAppBrowserGuide`・hook `useInAppBrowser`・設定 `inAppBrowser`(案内の文言)→ `API.md`「公開 hook」、見分けは lib `inAppBrowser`。ページ全体の帯は根の枠の部品と枠の設定(`src/app/_layout/`、既定は出さない、D133)
- fork の移行(旧 `thirdPartyProviders` → 後継の提供元の項目の名前): `.notices/20261130-133000-fork-entry.login-entries.mjs`(区切り fork-entry の notice が名指す)

### 新しい認証手段(身元の確認 → createWithIdentity → bindVerifiedIdentity → establishSession)

connectionProviders の項目で足せない方法(認可コードの流れでない物)を fork が route ごと足すときの組み方。口の契約は `API.md`。

```ts
// ① 身元の確認（fork の物: OAuth のコードの交換・id token の検証など）
const { subject, displayName, issuer, authTime } = await verifyWithProvider(request);

// ② 利用者を引く・作る（API.md「身元の公開の口」。issuer = 検証したトークンの iss をそのまま、iss の無い手段は項目が宣言した固定の文字列。
//    "line:" のような短い名前は作らない）
const { user, isNewUser } = await createWithIdentity({
  identity: { issuer, subject },
  displayName,
  ip,
});

// ③ 確かめた身元を利用者に結ぶ（同じ身元で引く）
const identity = await bindVerifiedIdentity({ accountId: subject, email: null, authTime, issuer, method: "oauth" });
if (!identity) throw new DomainError("ユーザー情報が見つかりません", { status: 404 });

// ④ セッションを出す（上の「セッションを出す」）
const response = NextResponse.json({ ok: true, isNewUser });
await establishSession({ cookies: response.cookies, identity, ip });
return response;
```

- 引く・絞る(`findByIdentity`・`listByIssuer`・`bindVerifiedIdentity`)は身元の表 `auth_identities` を読む。作り手は同じ取引で身元の行と用途 login の許可を書く(`createWithIdentity` = 本登録の送信・管理画面の作成の `userProviderAccount` の settle、`identity/linkLoginIdentity.ts`)
- 退会者(`withdrawn`)は 1 か所の判断(設定 `withdrawn`、`signup/withdrawn.ts`)の後、本登録の送信で `createWithIdentity`(`existingUserId`)が同じ users.id を `active` に戻す(監査 `user.rejoined`)。メールで戻る人のパスワードはフォームの値になる(自前の口の時の仕組みは [Internals.md](Internals.md) の「自前の資格は 1 人に 1 つ」)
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
- パスワードの再設定: `useForgotPassword` / `useResetPassword` → `services/client/passwordReset.ts` → `POST /api/auth/password/forgot`・`/reset`(D79 D80)。本体 = `services/server/reset`、画面 = API.md「パスワードの再設定」
- 管理者による利用者のパスワード設定: `useSetAccountPassword` → `services/client/setAccountPassword.ts` → `POST /api/admin/user/[userId]/password`(サーバーは `services/server/setAccountPassword.ts`: 保存先の振り分けとセッション失効)。user の更新(`update`)はパスワードを受けない
- 管理者が見る利用者の資格の要約: `useAdminCredentialSummary(userId)` → `services/client/adminCredentialSummary.ts` → `GET /api/admin/user/[userId]/credentials`(管理のユーザー管理モーダルの認証のタブがパスワードの欄を `canSetPassword` で出し分ける)
- 新規登録(`/signup`・`/entry` → メールの `/auth/continue` の『続ける』か外部の提供元 → `/signup/register` → `/signup/complete` のようこそ): Firebase のメールリンクは使わない(D8 D67)。hook・部品・同意の差し込みの欄は `API.md`「新規登録の画面」
- 利用者のログイン(`/login`): セクションコンテナ `UserLogin` = 外部ログインの失敗の知らせ `LoginErrorMessage`(`?login_error=<code>` を loader が検めて渡す、コードごとの決まった文言)+ メールのフォームの部品 `UserLoginEmailForm` + 外部のログインの入口 `LoginEntries` + 新規登録へのリンク。入口は loader が `listLoginEntries(connectionProviderRegistry, { redirectTo })` で作り props `loginEntries` で渡す(`/signup`・`/entry` も同じで、そこでは `LoginEntries` に `intent="signup"`。使える組が無ければ何も出ない)。`email_unavailable` の知らせは問い合わせの道も出す。手段を替える fork は自分の Screen(`_components/`)で `UserLoginEmailForm`(入口 `@/domains/core/auth/components/UserLogin`)と自分の手段を並べる(フォームを写さない。部品の中身は `API.md`「ログイン form」)
- 管理者ログイン: `AdminLogin` + `useAdminLogin` → `POST /api/auth/local/login`(自前のパスワードで入れる人だけ: 管理者の区分はいつも、一般の利用者は口 auth が local でスイッチ `userEmailPassword` が入の時。ほかは 403。失敗は `loginAudit` で記録)
- 自前のパスワードの続けての失敗のロック: 値は `authConfig.authLockout`(ロールの区分ごと、上書き `src/config/domains/auth.config.ts`)。上流の値 = 管理者は 5 回から毎回 30 分・15 回で永久(管理者が解く)、一般の利用者は 5 回から 1・5・15・30・60 分(60 を繰り返す)で永久にはしない。抜け道はパスワードの再設定。仕組みは [Internals.md](Internals.md) の「自前のパスワードのロック」
  - 一般の利用者には、続くロックの最初の 1 回だけメール `auth.loginLocked` で知らせる(数が 0 に戻った後のロックでまた 1 回)。退会者・メールの無い人・管理者には送らない
  - 送り箱(機能 `outbox`)から送る。送り箱を閉じた fork では応答の後に 1 回だけ試し、失敗は warn だけ(届かないことがある)
- 自前のログインの回数の制限: 失敗だけを IP(15 分 20 回)・サブネット(15 分 100 回)・入力されたメール(1 時間 20 回)ごとに数え、届いたら 429。値は rateLimit の規則 `loginFailureIp`・`loginFailureSubnet`・`loginFailureEmail`(上書き `src/config/domains/rateLimit.config.ts`)
  - 上流の値では、1 つのアカウントで 1 時間に起きる失敗は一般の利用者で最大 9 回、管理者で 6 回なので、先にロックが掛かる。`authLockout` をゆるめる fork は、この数が `loginFailureEmail` より小さいことを確かめる
  - パスワードの再設定はこの制限に掛からない(別の規則 `passwordReset`)。仕組みは [Internals.md](Internals.md) の「自前のログインの回数の制限」
- 登録まわりの失敗の記録: メールリンク・先行登録リンク・本登録・パスワード再設定の失敗は `signupAudit.recordSignupFailure` が理由つきで audit_logs に残す(`auth.signup.failed` / `auth.password_reset.failed`、流れと理由 = `constants/signupFailure.ts`、`loginAudit` と同じ形・個人情報の方針・保持 90 日・bestEffort)。黙った止め(使い捨てメール・Hide My Email)も記録し、利用者への答えは変えない
- 画面を作り替える fork は同じルートの `_components/` の Screen で公開 hook を呼び、返る `form` を `AppForm` + 任意の markup(`FieldRenderer` 等)で描く(hook の契約は `API.md`)

## API

- 公開の口(新しい認証手段)と公開 hook の契約: `API.md`(この README の API を分けた文書)
- 外部の提供元: `GET /api/auth/connections/[provider]/start`・`GET /api/auth/connections/[provider]/callback`(Usage「外部の提供元のつながり」)
- 登録: `POST /api/auth/links/signup`・`/links/continue`・`/signup/submit`、`GET /api/auth/signup/ticket`(API.md「登録の流れ」)
- `POST /api/auth/password/forgot`・`/password/reset`・`/password/account-status`・`/firebase/login`・`/local/login`・`/logout`・`/firebase-token`・`/verify-password`、`GET /api/auth/session`(確認と再発行)

### システムの連絡(メール)

認証のメールは連絡の定義(`plugs/messages/<名前>.ts`、鍵 `auth.<名前>`)で、送る口 `messagingService.sendMessage` が送る(仕組み: src/domains/core/messaging/services/server/sendMessage/README.md・src/lib/messaging/README.md)。

| 鍵 | 送り手 | 宛先 | 扱い |
| --- | --- | --- | --- |
| `auth.verification` | `issueLink`(kind signup、`POST /api/auth/links/signup`) | 入力のアドレス | required・リンクは `secretVar` |
| `auth.earlyRegistration` | `issueLink`(kind signup・入口 entry、同じ道) | 入力のアドレス | required・リンクは `secretVar` |
| `auth.passwordReset` | `issueLink`(kind reset、`POST /api/auth/password/forgot`。パスワードを持つ人だけ) | 入力のアドレス | required・リンクは `secretVar` |
| `auth.passwordChanged` | `completePasswordReset`(再設定の後。送りっぱなし、失敗は warn だけ) | 利用者(`users.email`) | required・セキュリティの知らせ・`record: "meta"` |
| `auth.emailChange` | `issueLink`(kind email_change、`requestEmailChange`・`POST /api/me/email/change`。メールの登録も同じ) | 新しいアドレス | required・リンクは `secretVar` |
| `auth.emailChanged` | `confirmEmailChange`(変更を使い切った後。前のアドレスがある時だけ。送りっぱなし、失敗は warn だけ) | 古いアドレス | required・セキュリティの知らせ・`record: "meta"`(新しいアドレスは出さない) |
| `auth.accountLocked` | `localLogin`（永続ロックの時。送りっぱなし、失敗は warn だけ） | 利用者（`users.email`） | 取引の連絡・`record: "meta"` |
| `auth.loginLocked` | 送り箱の処理 `auth.notifyLoginLocked`(一般の利用者の最初の一時のロックの時。積むのは `lockout/notice.ts`) | 利用者(`users.email`) | セキュリティの知らせ・`record: "meta"` |
| `auth.loginAdded` | `addConnectionUses`（用途 login を新しく足した時。送りっぱなし、失敗は warn だけ） | 利用者（メールのある人だけ） | セキュリティの知らせ・`record: "meta"` |

- required の 4 本は要求の中で短く送り直し、メールの配達が `sent` でなければ(失敗・不明・宛先の停止)DomainError(500)「…の送信に失敗しました: <理由>」(`sendMailMessage.ts`)
- 見た目はレイアウト(`src/domains/core/messaging/plugs/messagingLayouts/`、欄は意味で名づけ)
  - 9 本ともレイアウト `simple`(シンプル、D241): `heading` → `body`(段落は空行で区切る)→ 表 `details` → ボタン `button`(押せない時の URL はボタンの部品が下に出す)
  - リンクの 4 本: 本文 = 受付の文 + ボタンの案内 + 心当たりがない場合の文。セキュリティの知らせ 5 本(`accountLocked`・`loginLocked`・`loginAdded`・`passwordChanged`・`emailChanged`): 本文 = 説明 + 心当たりがない場合の文、表 = 発生時刻・提供元・制限の長さと終わり(アクセス元 IP は載せない、D131)。心当たりがある場合の段落は無い(D130)
  - `loginAdded`・`passwordChanged`・`emailChanged`: 心当たりがない場合 = 固定の文『第三者による不正な操作のおそれがあります。…下記のお問い合わせ先までご連絡ください。』(D129)+ 表の行『お問い合わせ先』= `{{contactEmail}}`。送り手が `securityNoticeContact()`(`@/business` の `company.email`)で埋め、空なら表の行を出さない
  - メール全体に通じる決まり文句(自動送信・返信不可など)は連絡に書かない: メールの共通設定の末尾の文(D236・D237)

## Extension

- 設定: 持ち主 `config.ts`(既定・型 `AuthOverride`・合成 `authConfig`)、上書き `src/config/domains/auth.config.ts`(値はリテラル、fork 独自の鍵は上書きの `export type Extra`)。鍵: `loginEntries`(ログインの入口の並び = 提供元の項目の名前、既定 `[]` = 使える組の全部。Usage「ログインの入口」)・`signup`(遷移先・進捗の表示・パスワード入力のモード・ロール選択・メール認証後の動作・Hide My Email の扱い)・`userEmailPassword`(一般の利用者 = 区分が admin でない人がメール + パスワードを使えるか、既定 `true`。ログイン・メールでの新規登録(/signup・/entry)・パスワードを忘れた / 再設定・マイページのパスワードの設定 / 変更。`false` = どれもサーバーが断る(403 `email_password_closed`、忘れた / 再設定は持たない人と同じ 404 `account_not_found`)。画面も読む: ログインのメールのフォーム・/signup と /entry のメールの form・『パスワードを忘れた方』を出さず、/forgot-password とマイページのパスワードの画面は notFound(マイページのパスワードは `emailPasswordOpenFor` で管理者は開)、/password/reset は開けたまま(リンクごとにサーバーが断る)。管理者はいつも使える。判断 `services/server/emailPassword.ts`。パスワードの置き場は選んだ口 auth の実装: local = 全ての区分が自前、firebase = 管理者だけ自前・一般の利用者は Firebase)・`withdrawn`(退会した人が戻った時、全入口: `rejoin` | `refuse`、既定 `rejoin`)・`withdrawnRefusal`(断る時の文言 `message` と問い合わせの道 `contactPath`)・`links`(確かめのリンクの寿命・宛先ごとの回数)・`registrationTicket`(登録の券の寿命)・`connections`(外部の提供元 × 用途の入切と求める情報 `{ [提供元]: { [用途]: { enabled, info? } } }`、書いていない組は閉。既定 line の login・notify と google の login と x の api が開、x の login は閉。鍵の揃わない提供元は項目の isConfigured が隠す。鍵・秘密は env)・`rateLimitWarning`(重複登録の警告の文言)
- ほかの置き場: サインアップの入切 = 門番の規則 `signup`・mode = `user/config.ts` の `signupMode`・セッション Cookie = `lib/jwt`・メールチェック = `lib/spamGuard`
- メールの見た目を替える fork はレイアウトの描き方の `.replace`、文言は上書きの `values`
- 登録の後の処理は milestone の定義(`user_registered`)を置く(Usage「登録の流れ」)
- 本登録フォームの同意の差し込み(受け口 `signupConsents`、0 個以上、`<ドメイン>/plugs/signupConsents/<名前>.ts` の `export const item: SignupConsentItem`、型は `@/domains/core/auth/types`、置いたら `pnpm generate extensions`): `{ name, handle({ userId, value, rejoin }, tx) }`。フォームの `consents.<name>` を送った項目だけを送信の取引の中で呼ぶ(形は項目が確かめる)。上流: messaging の `marketingConsent`(宣伝のメールの同意、D110)
- 外部の提供元を足す: lib の `plugs/connectionProviders/<名前>.ts`(`src/lib/authBackend/README.md` Extension)と設定 `connections` の組。auth の側は何も足さない
- 用途(受け口 `connectionUses`、0 個以上、`<ドメイン>/plugs/connectionUses/<名前>.ts` の `export const use: ConnectionUseItem`、型は `@/domains/core/auth/types`、名前 = ファイル名、置いたら `pnpm generate extensions`)
  - 項目 = `{ name, label?(画面の用途の名前、省略 = name), infoAsked, keyStorage(鍵の枠の名前の並び | "none"), perPersonLimit?, requests?, granted(ctx, tx), removed(ctx, reason, tx) }`。用途の概念を持つドメインに置く。上流: `login`(auth)・`notify`(messaging、1 人 1 つ)・`api`(userXProfile、鍵の枠 `oauth2`、1 人 1 つ)
  - 提供元 × 用途の要求(範囲・提供元の値)を作るのは片方だけ: 提供元の項目の `uses` に並ぶ組は提供元の `buildRequest`、並ばない提供元との組は用途の `requests[提供元]`。両方・どちらも無い enabled の組は読み手が投げる
  - `granted` / `removed` はつなぐ道(`addConnectionUses`・本登録の送信で付けた用途)・解除の道(`removeConnection`)の本体の取引の中で走る(外への副作用は `enqueueOutbox(tx, …)` だけ)。`granted` の文脈は `received`(届いた情報)と `setProviderState(state)`(その許可の状態を書く)を持つ。上流: `notify` は `line:friend` を友だちの状態の種に、`login`・`api` は何もしない
  - `keyStorage` と `perPersonLimit` は足す道が守る(Usage「外部の提供元のつながり」)
  - 身元を結んだ・外した時の業務の処理はここ(`granted` / `removed`)、提供元の側の出来事は受け口 `connectionEvents`。身元の節目の点は持たない
  - 読み手: `connectionCatalogOf(providers)`(`services/server/connections`、提供元は呼び手が `connectionProviderRegistry.list()` を渡す)→ 使える組(提供元が出せる・設定が enabled・用途のドメインが開いている)と要求・求める情報。再認証の欄は持たない
  - 提供元ごとの開いた用途: `openConnectionUses({ connections, uses, domainOpen })`(`services/server/connections/openUses.ts`、純関数)→ 提供元 → 設定が enabled で用途の項目のドメインが開いた用途の名前(提供元の鍵の有無は数えない)。読み手 = `pnpm ops setup status`(外部の準備の `need.connection`、鍵が要るかを知る)
- 提供元の出来事(受け口 `connectionEvents`、0 個以上、`<ドメイン>/plugs/connectionEvents/<名前>.ts` の `export const item: ConnectionEventHandler`、型は `@/domains/core/auth/types`、置いたら `pnpm generate extensions`)
  - 項目 = `{ provider, kinds, handle(ctx, tx) }`。`ctx` = `{ provider, event(ConnectionEvent: issuer・subject・eventId・kind・occurredAt・payload = 提供元の形のまま), identity({ id, userId, issuer, subject } | null), userId, receiptId }`。出来事の概念を持つドメインに置く
  - 走る所: 受け口・後で流す側の取引の中(Usage「提供元の出来事」)。外への副作用は `enqueueOutbox(tx, …)` だけ(取引が戻ると流し直されるため直に送らない)。門番で閉じたドメインの項目は外す
  - 上流の項目: `lineFriendStatus`(LINE の follow・unfollow → 通知の許可 `notify` の `provider_state` = `{ friend, changedAt }`。許可が無ければ何もしない)

## Internals

仕組みは `Internals.md`(この README の Internals を分けた文書)。

## Verification

- サーバー(セッション・失効の境目・establishSession・Firebase なしの自前のログイン): `pnpm test src/domains/core/auth/services/server`(全体は `pnpm test src/domains/core/auth/`)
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
