# auth — 公開の口と公開 hook

## Overview

auth の README の API を分けた文書(README が 20,000 字を超えるため)。新しい認証手段を足すときの公開の口と、画面を作り替えるときの公開 hook の契約を持つ。エンドポイントと連絡(メール)の鍵は `README.md` の API。

## API

### 新しい認証手段の公開の口

fork が上流に無いログインの方法を足すときに呼ぶ口。呼ぶ順: 身元の確認(fork)→ `createWithIdentity` → `bindVerifiedIdentity` → `establishSession`(`README.md` Usage「新しい認証手段」)。

| 口 | 置き場（import） | 引数 → 戻り値 | tx | 失敗時 |
|------|------|------|------|------|
| `establishSession` | `@/domains/core/auth/services/server/session/establishSession` | `{ cookies, identity: BoundIdentity, ip? }` → `{ sessionUser, requiresReactivation, expiresAt }` | なし（最終ログインの更新 `updateLastAuthenticated` も中でする） | `security_locked` / `pending` / `withdrawn` は 403 で何も書かない([Internals.md](Internals.md) の「セッションを出す口」) |
| `createWithIdentity` | `@/domains/core/auth/services/server/identity` | `{ identity: { issuer, subject } } \| { account: { email, password } }` + `{ displayName, role?, ip?, tx? }` → `{ user, isNewUser, isRejoin }` | 呼び手の tx（savepoint、一番外は `withAfterCommit`）か自分の 1 つ。`identity` は同じ TX で身元の行と login の許可。ログインの記録 signup は一番外のコミットの後 | 無いロールは 400。知らない発行元・Firebase の iss / `"local"` だけからの作成は 500（下の「身元の公開の口」）。`account` の同じメールは 409、ほかの提供元の誤りは 500。同時の作成の unique 違反は引き直して既存を返す |
| `findByIdentity` | `@/domains/core/auth/services/server/identity` | `{ issuer, subject }`, `{ tx? }` → 利用者 \| null | 渡せば呼び手の tx | 知らない発行元は 500。状態は見ない（退会者を断る呼び手はこれで見る） |
| `listByIssuer` | `@/domains/core/auth/services/server/identity` | `issuer`, `{ page, limit }` → `{ results, total }`（作成の新しい順、公開の列） | なし | 知らない発行元は 500。全件は取らない |
| 名前の部品（`sanitizeUserName`・`lockUserName`・`isUserNameTaken`・`findAvailableSuffixedUserName`・`withUserNameGuard`） | `@/domains/core/user/entities/userName`・`@/domains/core/user/services/server/helpers/nameAvailability` | 名前の整形・ロック・使用中の判定・空き名 | `lockUserName` は tx の中で（終わりまで保持） | `withUserNameGuard` は使用中で 409。普通は `createWithIdentity` に任せる（[user README](../user/README.md#名前の公開の部品)） |

- 口に入れない物: 招待コード・流入の記録・プロフィール・登録の後の milestone(`user_registered`)。要るなら呼び手が `isNewUser` のときに行う(milestone は `runPostRegistrationMilestones`、`services/server/postRegistrationMilestones.ts`)
- `establishSession` の部品: `assertSessionStatus(user)`(`session/sessionToken.ts`)・`issueBoundSessionToken(identity: BoundIdentity, { maxAge? })`(`session/establishSession.ts`: route が自分で Cookie を書く道のトークン。状態の分岐と最終ログインは呼び手)・`carriedOfVerifiedCredential(verified)`(口 auth の照合の結果 → 運ぶ値)。署名の部品 `issueSessionToken` は口に出さない(呼ぶのは establishSession.ts と refreshSession だけ)
- `verifyPasswordIdToken(token)` → `VerifiedCredential`(`@/domains/core/auth/services/server/passwordIdToken`): 選んだ実装の ID トークンを、パスワードで入った証明(手段 `pwd`)としてだけ通す。ほかの手段・分からない手段は `AuthCredentialRejectedError`。`passwordIdTokenOrNull` = 通らなければ null
- `bindVerifiedIdentity(verified)` → `BoundIdentity | null`(`@/domains/core/auth/services/server/identity`): 照合した資格(`VerifiedCredential`)を利用者に結ぶ。身元(`verified.issuer` と `accountId`)で身元の表を `findByIdentity` と同じに引く。居なければ null、用途 login の許可が無ければ `LoginGrantMissingError`(403、`identity/bindVerifiedIdentity.ts`)、失効の境目より前・認証時刻なし(境目があるとき)は 401。状態の分岐はしない

### 外部の提供元の流れ(startConnection・completeConnection・removeConnection)

`@/domains/core/auth/services/server/connections`。開始と戻りはルート `GET /api/auth/connections/[provider]/start`(クエリ `intent` = `login` 既定 / `signup`(登録の画面の入口、退会者の身元を登録の道へ、D124)・`redirect_after`。用途はクエリに無い: つながりは提供元ごとに 1 つ、D146)・`/callback` だけが呼ぶ(提供元の読み手 `connectionProviderRegistry` はルートが `@/wiring/authBackend` から渡す)。流れの中身は `README.md` Usage「外部の提供元のつながり」。

| 口 | 引数 → 戻り値 | 失敗時 |
|------|------|------|
| `startConnection` | `{ registry, providerName, intent?, redirectAfter, sessionUserId, cookies }` → `{ location }`(提供元の認可の URL。ログイン中で足りない用途が無ければサイト内の戻り先。流れの cookie を `cookies` に置く) | 知らない提供元・開いた用途の無い提供元は 404、セッションが無く login が閉なら 404 |
| `completeConnection` | `{ registry, providerName, query, requestCookies, responseCookies, sessionUserId, ip? }` → `{ redirectTo, error }`(ログインならセッションの cookie を書く、足すなら許可を書く) | 知らない提供元は 404。ほかは投げずに `redirectTo` にコード(`LOGIN_ERROR_CODES` / `CONNECTION_ERROR_CODES`) |
| `removeConnection` | `{ userId, identityId, reason, providers }` → なし(身元の許可を全部外す) | 無い・他人の身元・許可の無い身元は 404、最後のログインの方法は 409(ログインに使える身元の数え = `connections/store.ts` の `loginIdentityIdsOfUser`。`listConnections` の `soleLogin` も同じ) |
| `addConnectionUses`(`connections/addUse.ts`) | `{ userId, provider, pairs, verified }` → `{ created: string[] }` | 別の利用者の身元 `held_by_other`・1 人の上限 `limit_reached`(`ConnectionFlowError`、何も書かない) |
| `connectionStartUrl`(`services/client/connectionStartUrl.ts`、純関数) | `(provider, { redirectAfter?, intent? })` → サイト内のパス | 開始の URL を作るただ 1 つの関数 |

### つながりの公開の読み口と退会の後片付け(auth.connectionReads、02-8)

ほかのドメインは写しを作らず、ここから一括で読む(D55 D60)。入口 `@/domains/core/auth/services/server/connectionReads`(読み口だけの軽い入口。`services/server/connections` の索引は流れ → user → messaging へ届くので、ほかのドメインは読まない: messaging の送信チャンネルから読むと import の輪で落ちる)。退会の後片付け `withdrawConnections` は `services/server/connections` の索引。提供元は項目そのもの(`issuer`、`readKey` は `refresh` も)を渡す: ドメインは wiring の読み手を読まないので、自分の使う lib の項目を import する(messaging → lib line、X の利用 → lib x)。

| 口 | 形 | 中身 |
| --- | --- | --- |
| `listNotifyRecipients` | `(userIds, provider)` → `[{ userId, subject, providerState }]` | その提供元の通知の許可(用途 `notify`)が生きている身元。`providerState` = 許可の行の提供元の状態(LINE の友だちの状態など)。利用者は 500 人ずつ引く |
| `readInfos` | `(userIds, provider)` → `Map<userId, { 項目: 値 }>` | 情報の入れ物(届いた項目だけ、メール・画像は無い)。届いていない利用者は鍵に無い |
| `readKey` | `({ userId, provider, use })` → `{ accessToken, refreshToken, expiresAt, save(newKey) } \| null` | 用途の `keyStorage` の枠の鍵を復号して返す。許可・鍵が無い・使えない印 = null。期限の 60 秒前から、項目に `refresh` があれば行を押さえた取引で読み直して取り直し、暗号にして書き戻す(ほかが先に取り直していればそれを使う)。`save` = 呼び手が取り直した鍵を書き戻す(外された鍵は false) |
| `withdrawConnections` | `(userId, tx, enqueue)` → 外した数 | 退会の後片付け(D63 (7)、受け口 userLifecycle の auth の項目 `connections` が節目 cleanup の取引で呼ぶ): login 以外の許可を外し(用途の項目の removed は理由 `withdrawn`、提供元の名前の代わりに発行元)、使えなくした鍵を送り箱 `auth.revokeProviderKey` で取り消し、空の身元を消す。login の許可は戻りのために残す |

### 身元の公開の口(createWithIdentity・findByIdentity・listByIssuer)

身元つきの作成・身元で引く・発行元で絞る一覧は auth の公開の口(D15(a))。身元の無い利用者(デモ・シミュレーター・管理画面で作るだけ)は user の公開の create で、ここを通らない(ハッシュの無い local の `"simulator:<uuid>"` の行も身元なし)。

- 発行元(issuer)の字面: 照合したトークンの `iss` そのもの(Firebase = `https://securetoken.google.com/<projectId>`)、iss の範囲より subject の範囲が狭い提供元は項目が範囲を足した字面(LINE = `https://access.line.me#provider=<提供者の ID>`、`@/lib/line` の `lineIssuer()`)、iss の無い提供元は項目の宣言した字面(X = `https://x.com`)、自前 = `"local"`(`LOCAL_AUTH_ISSUER`)。`firebase:` `line:` のような短い名前は作らない
- 引く(`findByIdentity`)・絞る(`listByIssuer`)は身元の表 `auth_identities`。作る・戻す(`createWithIdentity`、呼び手は本登録の送信だけ)は行と同じ取引で身元の行と用途 login の許可も書く
- 利用者の行は身元を持たない(身元は `auth_identities` だけ。users の古い列は宣言だけで、読み手も書き手も無い)。メールの登録は `account` の枝、自前の身元は退会者の戻りだけ
- `account`: メールで登録するパスワード。`prepareSignupAccount({ email, password, existingUserId? })` を取引の外で(意図 → 口 auth で提供元のアカウントを作る。戻る利用者が選んだ実装のアカウントを持てば作らずにパスワードを替える。口が自前なら、戻る利用者は持つ身元によらずハッシュを作るだけ)→ `createWithIdentity({ …, account: prepared })` が行・身元・意図を閉じるのを同じ取引で(自前で戻る利用者は `giveOwnCredential` で資格を書き換え、ロックを消し、確定の後にそのメールのログインの失敗の数も消す) → 失敗したら `discardSignupAccount(prepared)`(作ったアカウントを消す、消す失敗は記録だけ)
- 入力: `email`(正規化済み)・`name`(フォームの値)・`role?`・`existingUserId?`(戻す退会者・古い仮の行)・`signup: { entry, method }`(節目 `created`)・`ip?`・`tx?`。戻り値 `{ user, isNewUser, isRejoin, identity }`(identity = セッションを出す身元)
- 行を書くのは user の書き手 `userService.createSignupUser`(auth だけが呼ぶ。新規 = 節目 `created` via signup、戻り = 同じ users.id を `active`・監査 `user.rejoined` は [user API](../user/API.md#本登録フォームの送信の書き手createsignupuser))
- `trustSystemIdentity(user, { reason: "demo" })` → `BoundIdentity`: 身元の証しの無い道(運ぶ値は 今・手段 `token`・身元なし)。`isBoundIdentity(x)` = 作り手 2 つの物か
- `BoundIdentity` = `{ user(users の行), carried, trust: "verified" | "system" }`。establishSession はこれしか受けない(形を真似た物は 500)
- `carried`(`SessionCarried`、照合の資格から作り手が作る: 手段は何を証したかを宣言する)= `{ authTime: 秒, methods: ("pwd" | "link" | "sms" | "oauth" | "token")[], identity: { issuer, subject } | null }`。issuer = 検証したトークンの iss をそのまま(iss の無い手段は項目が宣言した固定の文字列、自前は `"local"`)、身元の証しの無い道は `identity: null`。提供元が認証時刻を返さなければ照合した今、手段が分からなければ空。クレームと読み方は [Internals.md](Internals.md) の「セッションのクレーム」
- 運ぶ値を読む: `getSessionCarried()`(`services/server/session/getSessionUser.ts`)= 検証したトークンの値、セッションが無い・確かめられない時は null(必須のクレームの無い古いトークンも検証で落ちる)
- 状態を変えた後の出し直し: `refreshSessionForUser(cookies, user)`(`services/server/session/refreshSessionForUser.ts`)= 変えた後の DB の行を渡すだけ。セッションの利用者の組み立て(DB の値だけ)と運ぶ値の写し(`getSessionCarried`、検証できるセッションが無ければ 401)は auth が持つ。復帰の route(`POST /api/account-lifecycle/reactivate`)が呼ぶ

### 利用者のアカウントの読み口(auth.identityReads、02-6)

auth は利用者のアカウントを身元の表から読む(パスワードとロックは資格の表 `auth_password_credentials`、D97)。入口 `@/domains/core/auth/services/server/identity`:

| 口 | 引数 → 戻り値 | 中身 |
|------|------|------|
| `identitiesOf` | `(userId, tx?)` → 身元の行の並び | その利用者の身元の全部 |
| `identityFor` | `(userId, issuer, tx?)` → 身元の行 \| null | その発行元の身元 |
| `isAppAccount` | `(accountId)` → 真偽 | 提供元のアカウントの id が利用者の物か(`users.id` と同じ = 論理削除の行も、またはどれかの身元の subject)。電話の確認が一時のアカウントを消してよいかに使う。引けない時は投げる |
| `localCredentialOf` | `(userId, tx?)` → `{ identity, credential }` \| null | 自前の身元(発行元 `"local"`)とパスワードの資格(ハッシュ・失敗の数・一時のロック、無ければ null) |
| `withoutIdentitySql` | `(users.id の SQL)` → SQL | 身元を 1 つも持たない利用者の条件(`NOT EXISTS`、他のドメインが users の行を絞る。例 demo のゲスト) |
| `providerAccountOf` | `(userId, tx?)` → `{ issuer, subject }` \| null | 選んだ実装(Firebase など)のアカウント = その発行元の身元。自前の実装・身元の無い利用者(デモ・外部ログインだけ)は null。提供元を呼ばない(節目の tx の段でも読める) |

- `passwordAccountOf(userId)`(`identity/passwordAccount.ts`): `providerAccountOf` のうち、提供元のアカウントがパスワードを持つ物(口の `AuthAccount.hasPassword`。Google などがつながっていても、足したパスワードは数える)。パスワードを持つ人の判断はどれもこれと `localCredentialOf`(再設定・ログインの断りの理由・重複の手段 password・本人の設定 / 変更・管理者の設定・要約・ログインのメールの写し)。提供元を呼ぶ(取引の外で)
- `formerAccountOf(userId, tx?)`(`identity/formerAccount.ts`)→ `{ issuer, subject }` \| null: 以前の土台の人 = 口 auth が local の時、前の実装(Firebase)の login の許可のある身元を持つ本登録済みの人。発行元の字面だけで決め、提供元も env も読まない。ほかの実装を選んでいれば何も読まずに null。自前の資格の有無は見ない(呼び手が先に見る)。メールで引くのは `findFormerUserByEmail(email)`
- `deletedFormerAccountOf(userId, tx?)`(同じファイル)→ `{ issuer, subject }` \| null: 論理削除済みの人の以前の土台のアカウント。利用者の状態は見ず、論理削除されていなければ null。管理画面の作り直しだけが使う(受け口の項目の `formerAccountOf` を通す)
- `giveOwnCredential({ userId, hash, overwrite }, tx)`(`identity/ownCredential.ts`)→ `{ identity, written }`: 居る利用者に自前の身元・login の許可・パスワードを持たせるただ 1 つの道。利用者の行の鍵を取るので、取引の最初に呼ぶ([Internals.md](Internals.md) の「自前の資格は 1 人に 1 つ」)
- 自前のログインのロック: 決まりと数えは auth(値 `authConfig.authLockout`、`services/server/lockout`)、数と一時のロックは資格の行、永久のロックは `users.status` security_locked(移すのは user の `userService.lockForSecurity`)。管理者のロックの解除(security_locked から戻す)は userLifecycle の項目 `sessionInvalidation` が資格の行も消す。仕組みは [Internals.md](Internals.md) の「自前のパスワードのロック」
- 自前の store(`credentialStore.ts`): accountId = 自前の身元の subject、ハッシュは資格の行。メールで引く = `findLocalUserByEmail`(user の `listActiveByEmail` = 同じメールの論理削除されていない行のうち、自前の身元を持つ最初の行。自前のログインと dev-admin も使う)で、自前の身元が在る時だけ。ハッシュを書く = 資格の行。メールは自前の身元の利用者の行(user の `localCredentials`)
- user の受け口 userProviderAccount の auth の項目: 相手は `providerAccountOf`、settle は作成の意図が作ったアカウントの身元を結ぶ(意図の無い settle は意図を閉じるだけ)。自前の作り手は `linkLocalAccount`(自前の身元・login の許可・パスワードの資格を呼び手の TX で)。読み `localAccountOf`・`providerAccountOf`・`loginIssuersOf`(user は auth を読まないので、アカウントの種類と身元はこの項目から)
  - 以前の土台のアカウントだけを持つ論理削除済みの人の作り直し: `formerAccountOf(userId, tx?)` → `{ subject }` \| null(`deletedFormerAccountOf`)で見つけ、行を戻した後に同じ取引で `giveOwnAccount({ userId, passwordHash }, tx)`(`giveOwnCredential` の上書きあり)を呼ぶ
- 集計の口: `loginIssuersOf(userIds)`(利用者ごとのログインの発行元)・`countUsersByLoginIssuer(利用者の id の副問い合わせ)`(発行元ごとの数、身元の無い利用者は issuer null。analytics の登録の内訳が読む)

### 確かめのリンク・登録の券・メールの正規化・重複の確かめ(02-6)

新規登録と再設定のメールのリンクは auth の自前の値(Firebase のリンクは使わない、D8)。番号の確認・メールでのログインは無い(D66 D67)。

| 口(`@/domains/core/auth/services/server/…`。正規化だけ `@/utils`) | 引数 → 戻り値 | 中身 |
|------|------|------|
| `@/utils/normalizeEmail` の `normalizeEmail` | `(s)` → 文字列 | 前後の空白を除き NFC で小文字(Gmail の点・+ は残す、D91 (a))。比べる・書くメールはいつもこの値 |
| `@/utils/gmailMailbox` の `gmailMailboxOf` | `(正規化したメール)` → 文字列 \| null | 同じ Gmail の箱かを比べる名前(@ の前の点を除く、gmail.com = googlemail.com、D178)。Gmail でなければ null。使うのは登録済みか・ほかの人の物かの確かめだけ |
| `verificationLinks` の `issueLink` | `({ kind: signup \| reset \| email_change, email, userId?, context })` → `{ expiresAt }` | 値はハッシュだけを `auth_verification_links` に書き、メール(新規 = `auth.verification`、入口 entry = `auth.earlyRegistration`、再設定 = `auth.passwordReset`、メールの変更・登録 = `auth.emailChange`)で `/auth/continue?t=<値>&k=<種類>` を送る。同じ種類 × 宛先の前のリンクは使えなくなる |
| `verificationLinks` の `consumeLink` | `(token, kind, tx?)` → `{ kind, email, userId, context }` | 『続ける』の POST だけが呼ぶ(GET では使わない、D65)。1 回だけ。無い・使用済み・期限切れ・種類違いは同じ 400 `link_invalid` |
| `registrationTicket` の `openTicket` / `readTicket` / `closeTicket` | `(content, tx?)` → `{ token, ticket }` / `(token, tx?)` → 券 \| null / `(id, tx)` | 券の値はハッシュだけを `auth_registration_tickets` に。中身 = 確かめたメール・入口・外部の身元と受け取った情報・行き先(同じオリジンの相対パスだけ)・印(招待・流入)。フォームの取引の中で閉じる |
| `registrationTicket` の `openTicketFromSignupLink` | `(token)` → `{ token, ticket }` | 新規登録のリンクを使い切り、同じ取引で券を開く |
| `registrationTicket` の Cookie の口 | `setTicketCookie` / `ticketTokenOf` / `clearTicketCookie` | Cookie `reg_ticket`: httpOnly・本番 secure・sameSite lax・path /・券の期限まで |
| `duplicates` の `findAccountsByEmail` | `(email, { providers, tx? })` → `{ registered, means, providers, withdrawn, unavailable, userId, returning }` | 同じメール(正規化)の本登録済みの利用者と手段: `password`(パスワードでログイン)/ `providers`(`[{ name, label }]`、外部だけの人。渡した提供元の項目がある発行元だけで、項目の無い物(自前・Firebase・項目を外した提供元)は出さない、D187)/ `none`(案内できる手段が無い)。行は一意 `users_email_uq` が数える全部(論理削除の行も)を読み、論理削除の行(管理者の削除)だけが持つアドレスは `unavailable: true`(呼び手が 403 `email_unavailable` で断る、戻す行にしない、D122)。Gmail は点違いの行も読む(D178): 本登録済みが 1 人でも居れば当たり(ぴったり同じ行が先)、居なければぴったり同じ行、それも無ければ点違いの行で決める。退会済みだけは `withdrawn: true`(当たりにしない)。戻せる行(退会者、無ければ古い仮の行 pending)は `returning: { userId, status }`。提供元の項目は呼び手が `connectionProviderRegistry.list()` を渡す |

- 寿命と回数(`authConfig.links`・`authConfig.registrationTicket`): リンク 60 分・送り直しの間は置かない(D139)・宛先ごとに 1 時間 5 回(429 `link_email_limited`、rateLimit の scope `auth.linkEmail`)・券 60 分。IP ごとはルートの rateLimit
- `POST /api/auth/links/signup` `{ email, entry?: "signup" | "entry", destination? }`(門番 signup): 使い捨て・Hide My Email の扱いは今までと同じ。本登録済みに当たればメールを送らず 200 `{ status: "registered", means, providers }`(D86)、管理者が削除した(論理削除の)行だけが持つアドレスは 403 `{ message, code: "email_unavailable", details: { contactPath } }`(D122、送らない)、ほかは 200 `{ status: "sent" }`(退会済みだけの時も送る)。スイッチ `authConfig.userEmailPassword` が切なら何より先に 403 `{ message, code: "email_password_closed" }`(送らない)。招待の保留コードはリンクの値が運ぶ
- `POST /api/auth/links/continue` `{ token }`(門番 signup): 新規登録のリンクを使い切り、相手を決め直して(本登録済み 409 `already_registered`、リンクは使わない / 退会者を断る 403 `withdrawn_refused`)券を開き Cookie を置く → 200 `{ next: authConfig.signup.afterVerificationPath, destination }`。再設定のリンクはここでは使わない
- 期限切れの行は expiryRules の項目 `verificationLinksPrune`・`registrationTicketsPrune` が消す

### パスワードの再設定とログインの失敗の理由(auth.reset、02-6)

『パスワードを忘れた』はパスワードを持つ人の機能(D78 D89)。パスワードを持つ人 = 本登録済みの利用者のうち、自前の資格(`localCredentialOf`)か選んだ実装のパスワードを持つアカウント(`passwordAccountOf`、提供元の `hasPassword` を読む)を持つ人と、以前の土台の人(`formerAccountOf`。再設定で自前のパスワードを決める)。外部ログインだけの人・未登録は『このメールアドレスのアカウントはありません』(D79 D82)。入口 `@/domains/core/auth/services/server/reset`。

| 口 | 形 | 何をするか |
| --- | --- | --- |
| `passwordHolderOf` / `holderOfUser` | `(email \| userId, tx?)` → `{ userId, kind: local \| provider \| former, identity: { issuer, subject } } \| null` | パスワードを持つ人と、パスワードでログインする身元(`former` = 以前の土台の身元で、ログインはまだできない)。同じメールに何人か居れば former は最後。重複の確かめの手段 `password` も同じ判定 |
| `requestPasswordReset` | `({ email, destination? })` → `{ expiresAt }` | 持つ人に再設定のリンク(`issueLink` kind reset、行き先をリンクの値に)。居なければ `AccountNotFoundError`(404 `account_not_found`) |
| `completePasswordReset` | `({ body: { token, password }, cookies, ip? })` → `{ destination, requiresReactivation }` | 形(パスワードは本登録と同じ決まり)→ リンクを使い切る → `setAccountPassword`(資格を設定・ロックの数とそのメールのログインの失敗の数を戻す・全セッションを失効 = `sessions_invalidated_at`)→ 返った身元(以前の土台の人なら新しい自前の身元)で `bindVerifiedIdentity`(認証時刻 = 今)→ `establishSession`(今の端末へ出し直す)→ `auth.passwordChanged`(D80 D91 (d)) |
| `accountStatusOf` | `(email)` → `account_not_found \| wrong_password` | パスワードのログインを断られた理由(D82) |

- `POST /api/auth/password/forgot` `{ email, destination? }`(rateLimit `signupEmail` = 新規登録と同じ + 宛先ごと): 200 `{ status: "sent" }` / 404 `account_not_found`(スイッチ `userEmailPassword` が切の一般の利用者も同じ答えで送らない。`POST /api/auth/password/reset` も 404)/ 429 `link_email_limited`
- `POST /api/auth/password/reset` `{ token, password }`(rateLimit `passwordReset`): 200 `{ destination, requiresReactivation }` + セッションの Cookie / 400 `link_invalid`・入力 / 404 `account_not_found` / 403 セッションを出せない状態。リンクは GET では使わない(着地の画面の『続ける』の後に新しいパスワードと送る)
- `POST /api/auth/password/account-status` `{ email }`(rateLimit `signupEmail`): 200 `{ code, message }`。選んだ実装のパスワードをクライアントで確かめて断られた後に画面が聞く。ログインと同じく通常のメンテナンス中も通り(`maintenance: "pass"`)、厳しい段では 503
- ログインの失敗の理由(D82)= `constants/loginFailure.ts` の `LOGIN_FAILURE_CODES`(鍵だけ、文は `authConfig.login.texts.failures`): `account_not_found`『このメールアドレスのアカウントはありません』/ `wrong_password`『パスワードが違います』。自前のパスワードのログイン(`POST /api/auth/local/login`)は 401 でこの code を返す。以前の土台の人は、何を入れても `wrong_password`(画面が再設定へ案内する)。メール + パスワードを使えない人(スイッチ `userEmailPassword`、`services/server/emailPassword.ts`)は、自前のログインが 403『このアカウントではログインできません』、Firebase のログインの手段 pwd が 403 `email_password_closed`
- ロック中(D87): 自前のログインは 403 `{ code: "account_locked", details: { permanent, minutesLeft, lockedUntil } }`(`LOGIN_LOCKED_CODE`・`LoginLockedDetails`。message は `services/server/lockout/policy.ts` の文 = 管理者のログインがそのまま出す)。利用者の画面は `authConfig.login.texts` の `locked`(`{minutes}`)/ `lockedPermanent` を出し、ロック中に wrong_password は出さない
- 失敗の回数の上限: 自前のログインは 429 `{ code: "login_limited", message }`(`LOGIN_LIMITED_CODE`)。message は `authConfig.login.texts.limited` に待つ分を入れた文で、どの上限かは言わない。利用者の画面(`failure.kind` = `failed`)も管理者のログインもそのまま出す。`Retry-After` は付かない(付くのは Factory が断った 429 だけ)

### 登録の流れ(auth.signupFlow、02-6)

どの入口も 本人確認 → 登録の券 → 本登録フォーム → 送信で作る(D41 D77)。入口 = 券の `entry`(`signup` | `entry` | `login`)、方法 = `method`(`email` = 確かめのリンク / `password` = 自前の身元の券(今は開く道が無い、D124)/ 提供元の項目の名前)。入口 `@/domains/core/auth/services/server/signup`。

| 口 | 引数 → 戻り値 | 中身 |
|------|------|------|
| `resolveSignupTarget` | `({ email, identity, providers, ticketOpenedAt, tx? })` → `{ kind: "new" }` \| `{ kind: "return", userId, status }` | 相手を決める(券を開く時・フォームを見せる時・送信の時に同じ判断)。管理者が削除した(論理削除の)利用者のメール・身元 = 403 `email_unavailable`(`EmailUnavailableError`、D122)。本登録済み = 409 `already_registered`(`details: { means, providers }`。身元で見つけた退会者・古い仮の行も、同じ受信箱の本登録済みの人がほかに居れば同じ 409)、退会者 = 1 か所の判断。`ticketOpenedAt` = 読んだ券を開いた時刻(これから開く時は null): 戻す人の失効の境目(退会など)より前なら 400 `ticket_invalid` |
| `assertWithdrawnMayReturn` | `()` | 設定 `withdrawn` が `refuse` なら 403 `withdrawn_refused`(`details: { contactPath }`、文言 `withdrawnRefusal.message`) |
| `readSignupFormView` | `(token, { providers })` → フォームの値 | 下の `GET /api/auth/signup/ticket` |
| `submitSignup` | `({ token, form, providers, responseCookies, ip?, acquisition?, pendingInviteCode? })` → `{ user, destination, requiresReactivation, inviteCode, isRejoin }` | 下の `POST /api/auth/signup/submit` |

- 券を開く所: `POST /api/auth/links/continue`(メール)・外部の提供元の戻り(新しい身元・入口 `intent=signup` の退会者・古い仮の行、`connections/login.ts`)。退会者のログイン(`POST /api/auth/local/login`・Firebase のログイン・外部の提供元の入口 login)は 403 `account_unavailable`(券もセッションも出さない、D124)
- `GET /api/auth/signup/ticket`(門番 signup): 200 `{ email(表示だけ D76), entry, method, provider: { name, label } | null, initialName(外部 = 提供元の表示名、ほか空。退会者の戻りも同じ D124), rejoin, needsPassword(メールの登録だけ), destination }` / 400 `ticket_invalid`(無い・期限切れ・戻す人の退会より前に開いた券、submit も同じ)/ 409 / 403(`withdrawn_refused`・`email_unavailable`・`email_password_closed` = メールの券でスイッチ `userEmailPassword` が切、submit も同じ)。何も書かない
- `POST /api/auth/signup/submit`(門番 signup、回数 signupRegister + signupSubnet、reCAPTCHA REGISTER): 本文 `SignupSubmitSchema` = `{ name, password?, agreeToTerms: true, consents?: { [項目の name]: 値 }, role?, profileData?, inviteCode? }`(誰かとメールは券が持つ)
  - 1 つの節目の取引: 券を消す(同じ券の 2 回目 = 400 `ticket_invalid`)→ Gmail は箱ごとの錠(`signup/mailboxLock.ts`)を取って相手を決め直す(その間に点違いの登録が済んでいれば 409 `already_registered`)→ `createWithIdentity` → 外部の身元は情報の入れ物と用途 login の `granted` → 規約の同意の行(legal `recordTermsConsents`: 利用規約・プライバシーポリシー、版 = `lastUpdatedAt` ?? `enactedAt`)→ 受け口 `signupConsents` の項目
  - コミットの後(失敗しても登録は止めない): プロフィール・流入経路・招待コード(フォームの値 → 券の印 → 招待リンクの Cookie)・milestone `user_registered`・登録完了のメール → `bindVerifiedIdentity`(認証時刻 = 券を開いた時)→ `establishSession`
  - 200 `{ userId, destination, requiresReactivation, rejoin, inviteCode }`(users の行は返さない)+ セッションの Cookie、券・流入・招待の Cookie を消す / 400(入力・パスワード無し・券)/ 409(`already_registered`・名前の重複)/ 403 `withdrawn_refused`
- 外部の提供元の戻りの失敗: `/login?login_error=email_required`(提供元がメールを返さない D75)・`already_registered&means=<password|providers|none>&provider=<名前>`(D86 D91 (c))・`withdrawn`。始めた画面の行き先は `returnTo`
- 失敗の記録は signupAudit(flow `register`、券が無い = 理由 `not_pre_registered`、退会より前に開いた券 = `session_invalidated`)

### メールアドレスの変更・登録(auth.account、02-7)

メールの変更は新しいアドレスへの確かめのリンク(kind email_change)の『続ける』で切り替える(D81 D65)。メールの無い利用者の『メールを登録』も同じ道(D91 (f))。Firebase のメールの変更(oobCode)は使わない。入口 `@/domains/core/auth/services/server/account`。

| 口 | 形 | 何をするか |
| --- | --- | --- |
| `requestEmailChange` | `({ userId, email, destination? })` → `{ expiresAt }` | 正規化 → 今と同じ 400 `email_unchanged` → ほかの利用者(退会者・論理削除の行も = `users_email_uq` が数える行の全部、D91 (h) D73。Gmail は点違いの行も、D178)が持つ 409 `email_taken`(`EmailTakenError`)→ `issueLink`(kind email_change、`userId` = 本人、文脈 `{ destination }`)。今のアドレスは使い切るまで変わらない |
| `confirmEmailChange` | `({ token })` → `{ email, destination }` | リンクを使い切る → ぶつかりをもう一度(409 `email_taken`)→ `userService.update` が資格の操作の 3 段(意図 → 提供元のログインの名前 = パスワードを持つ人だけ → 本体の TX で `users.email` と意図を閉じる、D58 (1) D90)→ 前のアドレスがある時だけ古いアドレスへ `auth.emailChanged`(送りっぱなし)。行き先の既定 `EMAIL_CHANGE_DEFAULT_DESTINATION`(`/mypage/account`) |

- `POST /api/me/email/change` `{ email, destination? }`(createMeRoute、rateLimit `signupEmail` + 宛先ごと): 200 `{ status: "sent", expiresAt }` / 400 入力・`email_unchanged` / 409 `email_taken` / 429 `link_email_limited`
- `POST /api/auth/links/email-change` `{ token }`(公開・門番なし、rateLimit `signupEmail`): 着地の画面 `/auth/continue?k=email_change` の『続ける』だけが送る。セッションは要らない(リンクが本人を運ぶ)、出し直さない → 200 `{ next, email }` / 400 `link_invalid` / 409 `email_taken`
#### マイページの画面(`/mypage/account/email`・`/mypage/account/password`・`/auth/continue?k=email_change`)

client サービス `services/client/account.ts`。部品 `EditEmail`(props `currentEmail`)・`EditPassword`(props `{ mode: "set" }` \| `{ mode: "change", holder, email }`)・`EmailChangeContinue`(props `token`)は auth の components で、hook を呼んで描くだけ(見出しと戻る = user の `AccountPageHeader` は画面が置く)。
文言は設定 `authConfig.account.texts`(メールとパスワードの項目 `details*` は画面が `AccountDetails` の props `credentialTexts` に渡す。タイトル・プロフィール・電話の項目は `userConfig.account.texts`)。誤りの code の文も同じ設定(入力の検証の文は form の schema)。

| hook | 引数 | 戻り値 |
| --- | --- | --- |
| `useEmailChange({ destination? })` | `destination?`: 切り替えの後のサイト内のパス | `{ form, onSubmit, isSubmitting, sentTo, reset, rootErrorMessage }` |
| `useEmailChangeLinkContinue(token)` | `token`: リンクの値(無ければ null) | `{ continueLink, isContinuing, outcome }` |
| `useSetOwnPassword()` | なし | `{ form, onSubmit, isSubmitting, done, rootErrorMessage }` |
| `useChangeOwnPassword({ holder, email })` | `holder`: `own` \| `provider`・`email`: 本人のメール | `{ form, onSubmit, isSubmitting, done, rootErrorMessage }` |

- `useEmailChange`: form の項目 `email` → `POST /api/me/email/change`。メールの無い人の『メールを登録』も同じ。`email_unchanged`・`email_taken`・送り直しの早さ・宛先ごとの上限は `rootErrorMessage`
- `useEmailChangeLinkContinue`: 『続ける』を押した時だけ `POST /api/auth/links/email-change`(D65)。`outcome` = `done`(`email`・`next`、セッションは触らない)\| `invalid` \| `taken` \| `error`
- `useSetOwnPassword`: `password`・`passwordConfirmation` → `POST /api/me/password/set`。`password_exists`・`email_required`・`account_taken` は `rootErrorMessage`
- `useChangeOwnPassword`: `currentPassword`・`newPassword`・`newPasswordConfirmation`。`own` = `currentPassword` を送る / `provider` = 口 authClient の `signInWithPassword` で今のパスワードからログインし直し `currentIdToken` を送る(local の実装で呼ぶとアプリのセッションを作るので own では呼ばない)。今のパスワードの誤りは項目 `currentPassword` の誤り。成功で `refreshSession` の後 `done`
- `AccountDetails` のパスワードの項目: 持つ = 変更 / 持たずメールあり = 設定 / メールも無い = メールの画面へ(先に『メールを登録』)

- やめた道: 前のメールの確かめの送信・確定の route と hook、Firebase の同期のメールの変更、口 authClient の確かめの code の操作・パスワードの変更(名前の対応は告知 .notices/20261203-193000-account.md の 4)
- 同時に使い切った時のぶつかりの最後の守りは一意 `users_email_uq`(書き込みが 409)。Gmail の点違いどうしの同時の変更には最後の守りが無い(どちらも既にアカウントを持つ人なので、数は増えない)

### 本人のパスワード・連携サービス・ログインして連携する(auth.account、02-7)

入口 `@/domains/core/auth/services/server/account`。どれもログイン中の本人だけ(createMeRoute)、本人確認のやり直しは無い(D112)。

| 口 | 形 | 何をするか |
| --- | --- | --- |
| `setOwnPassword` | `({ userId, password })` | パスワードをまだ持たない人(外部ログインだけの人・以前の土台の人)が足す(D89 D101)。決まり `passwordRuleSchema` → 持つ人 409 `password_exists` → メールが無い 400 `email_required`(先に『メールを登録』)→ 資格の操作 1 つ(`attachPassword`: 自前 = `giveOwnCredential`、間に再設定が決めていれば 409 `password_exists` / 提供元 = 持つアカウント・同じメールのアカウント(ほかの人の物は 409 `account_taken`、D111 (d))・新しく作る、の 3 段)→ `auth.loginAdded`(メールのある人)。セッションは触らない |
| `changeOwnPassword` | `({ userId, currentPassword?, currentIdToken?, newPassword, cookies, ip? })` | 今のパスワード: 自前 = `currentPassword` をハッシュで / 提供元 = 画面が口 authClient で今のパスワードからログインし直したトークン `currentIdToken`(`passwordIdTokenOrNull` = 手段 pwd だけ、持つアカウントと同じ・認証が 5 分以内)。違えば 400 `wrong_password`、持たない(以前の土台の人も)400 `no_password` → `setAccountPassword`(全セッションを失効)→ 今の端末へ出し直す → `auth.passwordChanged` |
| `accountConnectionsOf(providers).listConnections` | `(userId)` → `[{ provider, label, connected, displayName?, soleLogin, stops: [{ use, label }], missing, inAppBrowserUsable }]` | 開いた提供元を 1 行ずつ(設定 `connections` の順、閉じた提供元は出ない D150)。`connected` = 開いた用途が全部付いている、`missing` = 付いていない開いた用途、`stops` = 解除で止まる物(付いている用途と用途の項目の `label`)、`soleLogin` = この身元が最後のログインの方法。表示名 = 情報の入れ物の `name`、設定 `connectionsDisplay.showNames` が false なら出さない(D59、メール・日付は出さない D147) |
| `accountConnectionsOf(providers).removeMyConnection` | `({ userId, provider })` | 本人のその提供元の身元を `removeConnection`(理由 user、許可を全部)で解く。無い 404・最後のログイン 409 |
| `claimTicketIdentity` | `({ userId, ticketToken, providers })` → `{ provider }` | 外部ログインが本登録済みのメールに当たった時の券(入口 login、提供元の身元)を本人に結ぶ(D91 (c))。`addConnectionUses` で券の頼んだ用途(古い券は login だけ、login が要る)を全部(ほかの人の身元 409 `held_by_other`・上限 409 `limit_reached`)→ 券を消す。無い・期限切れ 400 `ticket_invalid` |

- `POST /api/me/password/set` `{ password }` → 200 `{ ok: true }`(set・change とも、スイッチ `userEmailPassword` が切の一般の利用者は 403 `email_password_closed`、管理者は通る)
- `POST /api/me/password/change` `{ currentPassword?, currentIdToken?, newPassword }`(rateLimit `passwordChange`)→ 200 `{ ok: true }` + セッションの Cookie
- `GET /api/me/connections` → 200 `{ connections }` / `DELETE /api/me/connections/[provider]` → 200 `{ ok: true }`(その提供元の用途を全部外す)
- `POST /api/me/connections/claim-ticket`(券は Cookie `reg_ticket`)→ 200 `{ provider }` + Cookie を消す。外部ログインの戻りは already_registered の時に券を開いて Cookie を置いてから `/login?login_error=already_registered` へ送る

#### 連携サービスの画面(`/mypage/connections`・`/mypage/connections/claim`)

門番の規則 `mypageConnections`(親 `pageMypage`)、マイページのメニューの項目 `plugs/userMypageMenu/connections.ts`(user の増設点)。client サービス `services/client/connections.ts`。文言は設定 `authConfig.connectionsDisplay.texts`(`{provider}` = 提供元の名前、`errors` = `?connection_error=` のコードごと、`claim*` = ログインして連携する、`pageTitle`・`pageDescription` = 画面の名前と説明でマイページのメニューの項目と画面の見出しが読む、D143)。2 つの画面は見出しと戻る(user の `AccountPageHeader`: `/mypage/connections` は `pageTitle` で `/mypage` へ・その下に `pageDescription`、claim は `claimTitle` で `/mypage/connections` へ)を Screen が置く。

部品 `Connections`(`/mypage/connections`、props `{ initialConnections, redirectAfter, connectionError? }`)は開いた提供元を 1 行ずつ出す(見出しの段は無い、日付は出さない D147)。行の出し分けは `components/Connections/rowView.ts` の `connectionRowView`: 未連携 = 提供元の名前 +［連携する］(`connectLabel`)/ 連携中 = 提供元の名前 + 提供元での名前(`showNames` の時)+［解除］(`removeLabel`)/ 単独のログイン方法 = ［解除］の代わりに `soleLoginNote` / 足りない用途がある行 = ［連携する］(足りない分だけ)と［解除］の両方。［解除］は確認の窓(`removeConfirmTitle`・`removeConfirmBody`・`removeConfirmLabel`・`removeCancelLabel`、本文の下に止まる用途を 1 行ずつ)を開いてから `disconnect(provider)`(D146)。

| hook | 引数 | 戻り値 |
| --- | --- | --- |
| `useMyConnections({ initialConnections?, redirectAfter? })` | loader の一覧(初回の描画、SWR の fallbackData)・つないだ後の戻り先(`connectHref` の既定) | `{ connections, isLoaded, isLoading, error, connectHref(provider, redirectAfter?), disconnect(provider), disconnecting, disconnectError }`(行は `listConnections` の形。`connectHref` = `connectionStartUrl`、`disconnect` の 409 = 最後のログインの方法、404 = もう無い) |
| `useClaimTicket({ next })` | `next`: つないだ後の行き先 | `{ claim, isClaiming, outcome }` |

- `/mypage/connections` の loader: 一覧 `initialConnections`・`redirectAfter`(この画面)・`connectionError`(戻りの `?connection_error=` を検めた物)
- 部品 `Connections`(props = loader の値): 開いた提供元を 1 行ずつ(提供元の名前・表示名・止まる物・足りない用途があれば［連携する］= `connectHref`・付いていれば［解除］、最後のログインの方法は解除できない)・アプリ内ブラウザの案内。画面の作り直しは後の段
- ログインしてつなぐ(D91 (c)): 外部ログインが本登録済みのメールに当たると `/login?login_error=already_registered`(券の Cookie)。`/login` の loader はログインの後の行き先(フォームと入口)を `/mypage/connections/claim?next=<行き先>` にする(規則 `mypageConnections` が開いている時)。部品 `ConnectionClaim`(props `next`・`showTitle?`(既定 true、画面が同じ見出しを置く時は false))は『連携する』を押した時だけ `POST /api/me/connections/claim-ticket` → 行き先へ読み直し。`outcome` = `invalid`(券が無い)\| `heldByOther` \| `limit` \| `error`

### 資格の要約(getCredentialSummary)

画面がパスワードの項目や方法の出し分けを資格の置き場で書かずに読む要約(D14・D15(a))。

| 口 | 置き場（import） | 引数 → 戻り値 | 失敗時 |
|------|------|------|------|
| `getCredentialSummary` | `@/domains/core/auth/services/server/credentialSummary` | `userId` → `{ hasPassword, methods: AuthMethod[], selfPasswordChange, passwordHolder, loginIssuers: string[] }` \| null(loginIssuers = login の許可のある身元の発行元、管理画面の認証の方法の表示) | 居なければ null |
| `GET /api/me/credentials` | `createMeRoute`（本人） | → 要約そのもの | 行が無ければ 404 |
| `getAdminCredentialSummary` | 同上 | `userId` → 要約 + `lock: { failedLoginCount, lockedUntil, lastFailedLoginAt } \| null`(自前の資格のロックの状態、ISO の文字列。資格の無い利用者は null)+ `canSetPassword`(管理者がパスワードを設定できるか = パスワードを持つ、または以前の土台の人。管理の認証のタブのパスワードの欄) \| null | 居なければ null |
| `GET /api/admin/user/[userId]/credentials` | `createApiRoute`（`roleCategories: ["admin"]`） | → `getAdminCredentialSummary`(管理画面の認証・状態のタブ) | 居なければ 404 |

- `hasPassword`: パスワードの資格を持つか(以前の土台の人は false: マイページは『パスワードを設定』)。`selfPasswordChange`: 本人がマイページの手順でパスワードを変えられるか(= パスワードを持つ。持たない人は『パスワードを設定』)。`passwordHolder`: 持ち方 `own`(自前の資格)\| `provider`(選んだ実装のアカウント)\| null(持たない)。順は `holderOfUser` と同じ(自前が先)、変更の画面が今のパスワードの確かめ方を選ぶ。`methods`: 使える方法(セッションのクレーム amr と同じ語)
- 身元と資格の表から(`summarizeCredentials`、02-6): 自前の資格にハッシュ → `pwd` | 選んだ実装のパスワードを持つアカウント(`passwordAccountOf`)→ `pwd`・`link`、本人が変えられる | ほかの身元の login の許可 → `oauth` | デモ → `token`。重ねて並べる(`hasPassword` = 前の 2 つのどれか)
- ハッシュは読むだけで返さない。client の読み手: 本人 = `useCredentialSummary()` → `{ summary, isLoading, error }`(`@/domains/core/auth/hooks/useCredentialSummary`、client の口 `fetchCredentialSummary`、SWR のキー `hooks/keys.ts`)、管理 = `useAdminCredentialSummary`
- サーバーで描く画面は loader で `getCredentialSummary` を読んで渡す: `/mypage/account` の loader → `AccountDetails` の `credentialSummary`(パスワードの項目 = `selfPasswordChange`)、`/mypage/account/password` の loader(メール無しは `/mypage/account` へ。持つ = mode change と `passwordHolder`、持たない = mode set)

### 管理者によるパスワード設定

| 口 | 置き場（import） | 引数 → 戻り値 | 失敗時 |
|------|------|------|------|
| `setAccountPassword` | `@/domains/core/auth/services/server/setAccountPassword` | `(userId, password)` → `{ issuer, subject }`(そのパスワードでログインする身元) | パスワードの決まり(`@/lib/passwordHash` の `passwordRuleSchema`: 8〜128 文字・先頭と末尾に空白なし、値は削らずに保存)に合わなければ 400(その文)・利用者が無ければ 404・パスワードを持たない人(外部ログインだけなど。以前の土台の人は通る)は 400・提供元の失敗は 500「パスワードの更新に失敗しました」(未設定は素通し) |
| `POST /api/admin/user/[userId]/password` | route(管理者のみ) | body `{ password }` → `{ ok: true }` | 上と同じ |

- 保存先は身元の表で振り分ける: 自前の資格を持つ人と以前の土台の人 = 自前の資格(`giveOwnCredential`、無ければ身元から作る)+ 資格の行のロックアウトの数のリセットを 1 つの TX で | 選んだ実装のパスワードを持つアカウント = 資格の操作 `credentialOps.setPassword`(下の「資格の操作」の 3 段)| ほか 400。設定の後は `invalidateSessionsForUser`(reason `password_change`)で全セッションを失効
- user の `update` はパスワードを書かない(`newPassword` / `password` は 400)

### 資格の操作(credentialOps)

提供元(口 auth の外部の実装)へ資格を書くのはここだけ(`@/domains/core/auth/services/server/credentials`)。3 段: ① 意図を積む(自分の短い書き込み)→ ② 取引の外で提供元を呼ぶ(断られたら意図を `failed` で閉じて投げる)→ ③ 呼び手が本体の取引で DB を書き `settle` で閉じる。

| 口 | 引数 → 戻り値 | 提供元へ |
|------|------|------|
| `createAccount` | `({ email, password }, tx?)` → `{ accountId, intentId, localPasswordHash? }` | 選んだ実装のアカウントを作る(同じメールは `AuthAccountExistsError`)。作った id を意図に足す。自前(local)の実装は意図も書き込みも無く、id(新しい UUID)とハッシュ `localPasswordHash` を返す(③ の `linkCreatedAccount` が自前の身元・login の許可・資格を書く) |
| `compensateAccount` | `({ issuer, subject, intentId }, tx?)` → `void` | 作ったアカウントを消し、意図を `compensated` で閉じる(消す失敗は記録だけ) |
| `createdAccountOf` | `({ intentId }, tx?)` → `string \| null` | (提供元を呼ばない)作成の意図が作ったアカウントの id。③ の取引で身元を書く呼び手が読む |
| `setPassword` | `({ userId, account, password })` → `{ intentId }` | パスワードにする |
| `setLoginEmail` | `({ userId, account, email })` → `{ intentId }` | ログインの名前のメールにする |
| `settle` | `({ intentId }, { userId?, tx? })` → `void` | ③ 意図を `done` で閉じる(`intentId` null は何もしない) |

- `account` = `CredentialAccount` = 身元 `{ issuer, subject }`(subject = 提供元のアカウントの id)。意図の表の列 `provider_type` は発行元からの読み替え(意図の表の自分の列、照合は読まない)。照合の create_account は、その id の身元(選んだ実装の発行元)が在れば done
- 提供元に写すのは資格だけ(メール・パスワード)。表示名と電話番号は写さない
- 自前(local)の実装は意図を積まない(`intentId` null。資格は自分の DB に呼び手の取引の中で書く)
- user の書き手は受け口 `userProviderAccount` の auth の項目ごしに使う(`create` / `remove` / `setPassword` / `setLoginEmail` / `settle`。user は auth を読まない)
- 表 `auth_intents`(`entities/authIntent/`): 操作・利用者・提供元の id・目標の値(メール。秘密は書かない)・状態 `pending` | `done` | `failed` | `compensated`

### 公開 hook

認証の守り(reCAPTCHA・ID トークン・セッション更新・遷移)と form の処理は `hooks/` 直下の公開 hook が持ち、既定の部品は hook を呼んで描くだけ。契約 = hook の名前・引数・戻り値・form の項目名。

- 内部(公開 hook の中身): `hooks/registration/`(本登録フォームの形 `signupFormEntities.ts`・プロフィール・429 の見分け)・`hooks/signup/`(メールの form の形)。HTTP は `services/client/signup.ts`

#### 新規登録の画面(`/signup`・`/entry`・`/auth/continue`・`/signup/register`・`/signup/complete`)

どの入口も 確かめのリンク(メール)か外部の提供元 → 登録の券 → 本登録フォーム → ようこそ の 1 つの流れ(サーバーは上の「登録の流れ」)。文言・行き先は設定 `authConfig.signup.texts`・`welcomeDestination`。

| hook | 引数 | 戻り値 |
| --- | --- | --- |
| `useSignupStart({ entry, destination? })` | `entry`: `"signup"` \| `"entry"`(事前登録)・`destination?`: 登録の後に移るサイト内のパス | `{ form, onSubmit, isSubmitting, result, reset, rootErrorMessage, recaptchaV2 }` |
| `useSignupLinkContinue(token)` | `token`: リンクの値(無ければ null = 使えないリンク) | `{ continueLink, isContinuing, outcome }` |
| `useSignupRegistrationForm({ consentSlots })` | `consentSlots`: 開いた同意の差し込み `[{ name, label }]`(loader の `signupConsentSlots()`) | `{ view, isLoadingView, outcome, form, onSubmit, isSubmitting, rootErrorMessage, passwordConfirmationRequired, consentSlots, selectedRole, profiles, inviteCodeState, recaptchaV2, rateLimitWarning }` |

- `useSignupStart`: form の項目 `email`。reCAPTCHA v3(SEND_EMAIL_LINK)→ `POST /api/auth/links/signup`。結果は同じ画面に出す `result` = `{ kind: "sent", email }` \| `{ kind: "registered", email, means, providers }`(D86)\| `{ kind: "refused", email, message, contactPath }`(403 `email_unavailable` = 管理者が削除した利用者のメール、送らない D122)。`reset()` は結果を消して入力へ戻る(行き先は保つ)。v2 の確かめの後は保留の宛先へ自動で送り直す
- `useSignupLinkContinue`: 開いただけではリンクを使わない(D65)。`continueLink()` で `POST /api/auth/links/continue` → 応答の `next`(本登録フォーム)へ。`outcome` = `invalid`(期限切れ・使用済み)\| `registered`(`means`・`providers`)\| `refused`(`withdrawn_refused`・`email_unavailable`、`message`・`contactPath`)\| `error`
- `useSignupRegistrationForm`: 券の値 `view`(`GET /api/auth/signup/ticket`、読む間は `isLoadingView`)で形が決まる。form の項目 `name`(初期値 = `view.initialName`)・`password` と `passwordConfirmation`(`view.needsPassword` の時だけ、確認は double モード)・`agreeToTerms`・`consents.<差し込みの名前>`(既定 false)・`role`・`profileData`・`inviteCode`。メールは `view.email` の表示だけ(書き換えない、D76)
  - `onSubmit`: 未適用の招待コードなら止める → reCAPTCHA v3(REGISTER)→ `POST /api/auth/signup/submit` → `refreshSession` → `/signup/complete?next=<行き先>` へページの読み直し(利用者が替わる、D139)。v2 の後は保留の内容で送り直す。429 は `rateLimitWarning`(silent は `rootErrorMessage`)
  - `outcome` = `ticketInvalid`(券が無い・期限切れ)\| `registered` \| `refused`(退会者を断る `withdrawn_refused`・管理者が削除したメール `email_unavailable`)。券を読む時の誤りも同じ
  - `view.rejoin` = 退会者の戻り(同じ users.id に戻す。フォームは普通の本登録フォームと見た目も同じで、案内の枠は出さない、D123 D124)
- 部品: `Signup`(最初の画面のセクションコンテナ、props `loginEntries`・`destination?`。メールの form はスイッチ `userEmailPassword` が入の時だけ、`/entry` も同じ)・`SignupEmailForm`(入口 `@/domains/core/auth/components/Signup`、props `entry`・`destination?`。`/entry` もこれ)・`SignupContinue`(props `token`)・`Registration`(props `consentSlots`)・`SignupRegistrationForm`(props `registration` = hook の戻り値)・`SignupConsentFields`(入口 `@/domains/core/auth/components/Registration`、props `control`・`slots` = hook の `form.control`・`consentSlots`。開いた差し込みを 1 つずつ `consents.<name>` のチェックに結ぶ。上流のフォームが使い、写したフォームも規約の欄の後・送信ボタンの近くに 1 行で置く)・`SignupGuidance`(props `means`・`providers`。スイッチ `userEmailPassword` が切の `password` は `none` と同じ。どの手段も文だけでボタンは出さない。`SignupContinue` と `Registration` は本登録済みの時、この文の下に `LoginLinkButton` を 1 つ置く、D187。`none` は `texts.registeredNone` を `WithdrawnRefusal` の形で、問い合わせの道 `withdrawnRefusal.contactPath` が在ればリンク)・`LoginLinkButton`(入口 `@/domains/core/auth/components/common/LoginLinkButton`、props なし。`/login` への『ログインはこちら』。`Signup` の下もこれ)・`WithdrawnRefusal`(props `message?`・`contactPath?`)
- 同意の差し込み: 増設点 `signupConsents` の項目が `label` を持ち、今記録する(`isActive()`、省略 = いつも。上流の `marketingConsent` = 門 `messagingPromotionEmail` が開)時だけ、上流のフォームがチェックを 1 つ出す(既定は外れ・規約とは別、D110)。記録しない間の項目は送信でも呼ばない(届いた値は知らない鍵と同じく読まない)。label = 項目が記録する文(上流 messaging の `marketingConsent` = 設定 `promotionConsent.label`、D234)

#### ログイン form(`/login`)

| 名前 | 引数 | 戻り値 |
| --- | --- | --- |
| `useEmailPasswordLogin()`(hook) | なし | `{ signIn, isLoading, failure, clearFailure }`。`signIn({ email, password })` → `{ session, requiresReactivation }`(session = 認証の口のログインしたアカウント `AuthClientSession`、失敗は投げる) |
| `UserLoginEmailForm`(部品、入口 `@/domains/core/auth/components/UserLogin`) | `redirectTo?: string`(ログインの後の移り先、既定 `"/"`)・`hasOtherMeans?: boolean`(ほかの方法が同じ画面にあるか、既定 false) | メールとパスワードの欄・パスワードを忘れた人へのリンク(`returnTo` を運ぶ)・失敗の文と抜け道・送信ボタンを描く |

- `failure` = `LoginFailure` `{ kind, message, showReset, showOtherMeans }`(失敗の時に hook が作る、D82 D87): kind = `account_not_found` \| `wrong_password` \| `locked` \| `failed`。自前のログインは応答の code から、選んだ実装(Firebase など)が資格を断った時は `POST /api/auth/password/account-status` で聞く。提供元のロック(`auth/too-many-requests`)は分の無い `lockedNoTime`。一時のロックは再設定とほかの方法の案内、永続のロックはサポートへ(再設定では戻らない)
- `UserLoginEmailForm` は入力の状態・送信(二重の送信を止める)・休会中の利用者の `/reactivate` への移動を自分で持ち、文は hook の `failure`。既定の `UserLogin` は `hasOtherMeans` = 入口があるか で描く
| 部品 | props | 描く物 |
| --- | --- | --- |
| `UserLogin`(セクションコンテナ) | `redirectTo?`・`loginEntries: LoginEntry[]`(必須、loader の `listLoginEntries`)・`loginError?: LoginMethodErrorCode \| null` | 失敗の知らせ・メールのフォーム(スイッチ `userEmailPassword` が入の時だけ)・入口の一覧・新規登録へのリンク |
| `LoginEntries`(入口 `@/domains/core/auth/components/LoginEntries`、`Signup` からも) | `entries: LoginEntry[]`・`intent?: "login" \| "signup"`(`/signup`・`/entry` は `signup` = 開始の route に `&intent=signup`、D124)・`divider?: boolean`(「または」の区切り、既定 true。上に何も無い時 = スイッチ `userEmailPassword` が切の画面は false、D141) | 「または」の区切り・アプリ内ブラウザで使えない入口がある時の案内 `InAppBrowserGuide`・入口ごとのボタン(開始の route `connectionStartUrl(提供元)` へのリンク、画面を移す方式だけ)。入口が無ければ何も描かない |
| `InAppBrowserGuide`(入口 `@/domains/core/auth/components/InAppBrowserGuide`) | `providers: { name, label, inAppBrowserUsable }[]`(画面に並ぶ方法、提供元の項目の宣言) | アプリ内ブラウザの中で使えない方法がある時だけ、その名前を入れた案内(`authConfig.inAppBrowser.texts.guide`、`{providers}`)と『通常ブラウザで開く』(移る手段が無い iPhone ほかは手順の文 `iosSteps` とページの URL)。方法のボタンは呼び手が並べ、押せるまま(D64 (3)) |
| `LoginErrorMessage`(入口 `@/domains/core/auth/components/LoginError`) | `code?: LoginMethodErrorCode \| null` | コードごとの決まった文言(コードの一覧は `services/server/connections/flow/errors.ts` の `LOGIN_ERROR_CODES`。`email_unavailable` は問い合わせの道も出す)。無ければ何も描かない |

#### パスワードの再設定(`/forgot-password`・`/password/reset`)

送る → メールのリンク(`/auth/continue?k=reset` が `/password/reset?t=<値>` へ移す)→ 新しいパスワードで『続ける』(リンクを使い切るのはこの POST だけ、D65)→ 今の端末でログインしてリンクが運んだ行き先へ(D80)。文言は `authConfig.passwordReset.texts`。client サービス `services/client/passwordReset.ts`。スイッチ `userEmailPassword` が切なら `/forgot-password` は notFound、`ResetPassword` の送り直しのリンクも出さない(`/password/reset` は開けたまま、D141)

| hook | 引数 | 戻り値 |
| --- | --- | --- |
| `useForgotPassword({ destination? })` | `destination?`: 再設定の後に戻すサイト内のパス(loader が `returnTo` を検めて渡す) | `{ form, onSubmit, isSubmitting, result, reset, rootErrorMessage }` |
| `useResetPassword({ token })` | `token`: リンクの値(無ければ null = 使えないリンク) | `{ form, onSubmit, isSubmitting, linkInvalid, rootErrorMessage }` |

- `useForgotPassword`: form の項目 `email` → `POST /api/auth/password/forgot`。`result` = `{ kind: "sent", email }` \| `{ kind: "notFound", email }`(アカウントが無い、その場で文と新規登録への道、D79)。宛先ごとの上限(`emailLimited`)は `rootErrorMessage`
- `useResetPassword`: form の項目 `password`・`passwordConfirmation`(パスワードの決まりは本登録と同じ)→ `POST /api/auth/password/reset` → `refreshSession` → 行き先へページの読み直し(休会中は `/reactivate`、行き先が無ければ `/`。完了の画面は無い)。`link_invalid`・`account_not_found` は `linkInvalid`
- 部品: `ForgotPassword`(props `destination?`)・`ResetPassword`(props `token`)。どちらも hook を呼んで描くだけ。画面の題は部品が描かず、Screen が文言 `forgotTitle`・`resetTitle` をページの題に出す(自分の Screen で包む時も題は Screen に置く)

- `Signup`(セクションコンテナ)も `loginEntries: LoginEntry[]` を必須で受ける(`/signup` の loader が作る。`/entry` の `EntrySignupSection` も同じ)。`destination?` = 登録の後の行き先(loader が `returnTo` を検めて渡す)
- 並べ方を変える Screen は部品を並べ、見た目ごと作り直すなら hook を呼んで自分の form を描く

#### アプリ内ブラウザ

- `useInAppBrowser()`(`hooks/useInAppBrowser.ts`)→ `{ detection, inside, reopen() }`。見分け(lib `inAppBrowser` の `detectInAppBrowser`)は描いた後に行う(サーバーの描画と最初の描画は `detection` null・`inside` false)。`reopen()` は手段が url / intent なら移り、text なら何もしない。見分けは案内のためだけで、許す・断るに使わない
- ページ全体の帯と開き直しの印を消す働きは根の枠の部品と枠の設定(`src/app/_layout/`、D133)。auth に残るのはログイン・用途を足す画面の案内 `InAppBrowserGuide` だけ
- 外部ログインの入り方は画面を移す方式だけ(D64 (1)): 提供元の項目の開始の route(`LoginEntries` のリンク、`/api/auth/connections/[provider]/start`)→ 提供元 → callback。小窓の方式は無い

#### ログインの入口(サーバーの読み手)

- `listLoginEntries(registry, { redirectTo? })`(`@/domains/core/auth/services/server/loginEntries`)→ `LoginEntry[]` = `{ name, label, href, inAppBrowserUsable }`(今使えるログインの組 = 提供元 × 用途 login だけ。旧 `kind` と Firebase の形は退役)。loader が `@/wiring/authBackend` の `connectionProviderRegistry` を渡す。並び・飛ばす名前・href は `README.md` Usage「ログインの入口」

#### 画面の処理(`/logout`・`/signup/complete`)

既定の `_screen` 部品はこの hook を呼んで描くだけ(部品は上流専用・約束なし、引数は足さない)。

| hook | 引数 | 戻り値 |
| --- | --- | --- |
| `useAutoLogout({ redirectTo })` | `redirectTo: string`（ログアウト後の遷移先。loader が内部パスに限定した値） | `{ isLoading, error, retry }` |
| `useSignupComplete()` | なし | `{ isChecking, isValidTransition, destination, entry }` |

- `useAutoLogout`: mount で 1 回だけ `useLogout` の logout を呼ぶ(StrictMode の 2 回目の effect でも 1 回)。成功で `redirectTo` へページの読み直し(D139)。失敗は `error`(`HttpError | null`)に入り、`retry()` で呼び直す(手動のボタンは `LogoutButton` でもよい)
- `useSignupComplete`(ようこそ): 遷移の守り(`/signup/register` からのトークン付き遷移だけを通し、それ以外はエラー画面)と、正当な遷移でのサインアップ完了コンバージョン(mount あたり 1 回、env 未設定なら何もしない)。`destination` = URL の `?next=` をサイト内のパスに限った物(無ければ `signup.welcomeDestination`、入口 entry は `entryWelcomeDestination`)。`entry` = `"entry"`(URL の `?entry=entry`、本登録フォームの hook が券の入口 `/entry` の時に付ける)か `"signup"`。文言は `entry` で `texts.entryWelcome*` / `welcome*` を選ぶ(D91 (e))。`isChecking` の間は読み込み中を描く
