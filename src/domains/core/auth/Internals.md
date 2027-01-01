# auth — Internals

## Overview

auth の README の Internals を分けた文書。セッション・クレーム・セッションを出す口・資格の操作の照合・身元と用途の表・宣伝の同意・ページの認可・置き場所の検査・クライアントのセッションの仕組み。

## Internals

### セッション

- JWT のみのセッション。セッションテーブルは持たない。Cookie 名は `__session`(`src/lib/jwt/config.ts` の `cookieName`、上書き `src/config/lib/jwt.config.ts`。もともと Firebase Hosting が転送する唯一の Cookie 名に合わせた物)。`SameSite=Lax` / `HttpOnly` / `Secure` / `path=/`(`constants/session.ts`)
- 有効期限は既定 7 日(`lib/jwt` の設定)、デモユーザー 10 分(`demo` の設定の `session.maxAgeSeconds`、デモのログインの機能が開のとき)。`GET /api/auth/session` で再発行するローリングセッション。再発行も `resolveSessionUser`(DB 照合・強制失効チェック)を通し、新トークンは DB の現在値と旧トークンの運ぶ値(`getSessionCarried`)から `refreshSession` で署名する(変わるのは発行時刻と期限だけ)(失効済み / ユーザー不在 → 401 + Cookie 削除)
- `resolveSessionUser`(`services/server/session/token.ts`)が JWT 検証後に DB から現在値を引いて `SessionUser` を組み立てる。管理画面でのステータス・ロール変更は次のリクエストで反映される。DB 障害時は null(安全側)
- 強制失効: `invalidateSessionsForUser`(`services/server/sessionInvalidation.ts`)が user の `userService.invalidateSessionBoundary` で `users.sessions_invalidated_at` を更新し(users を書くのは user のサービスだけ)、それより前に発行された JWT(`iat < sessions_invalidated_at`)を `resolveSessionUser` が拒否する
  - 身元を利用者に結ぶとき(`bindVerifiedIdentity`、デモのほかのどのログインも通る)も、照合の結果の `authTime`(その提供元のセッションの認証時刻)が境目より前なら 401(Firebase の取り消しが失敗していても止まる)。比較は `services/server/session/invalidationBoundary.ts`
  - 境界時刻・監査ログ `auth.session.invalidated`・提供元の側のログインの失効(送り箱 `auth.revokeSessions`。Firebase = リフレッシュトークンの revoke)を 1 つの TX で書く。取引の中で提供元を呼ばず、積んだ行はコミットの後に押す(保証は定期処理 outbox-dispatch)。選んだ実装のアカウントを持たない利用者(自前の身元・外部ログインだけ)は積まない
  - 発火元: パスワード変更(`setAccountPassword` → `invalidateSessionsForUser`、`withOutbox` の TX)と `banned` / `security_locked` / `withdrawn` への遷移(管理の変更・一括変更・ログインロックアウト・本人の退会・論理削除。auth の userLifecycle の項目 `plugs/userLifecycle/sessionInvalidation.ts` が遷移の TX の中で同じ 3 つを書く)。退会ではアカウントを無効にしない
  - 退会者が同じ users.id に戻っても境目は残る: 退会の前のセッションは切れたまま、戻った時に出すセッションは通る(認証時刻 = 登録の券を開いた時刻、退会と同じ秒でも通す)。退会より前に開いた登録の券は、フォームを見せる時も送る時も 400 `ticket_invalid`(`services/server/signup/target.ts`)
- `getTokenOnlySession` は JWT クレームのみ(DB を引かない stale な値)。監査ログの actor 抽出やデモ判定など
- 印(セッションの Cookie)がある時は、`getSessionUser`・`getTokenOnlySession` が確かめの前に `connection()`(next/server)を待つ = request の時だけ確かめる(JWT の期限は今の時刻、利用者は DB の現在値 = request のデータ)。`partialPrefetching` のセッションごとの殻の事前の描画ではそこで止まり、セッションの部分は穴になる(時刻を読むと Cache Components が事前の描画を落とす)。印の無い描画(未ログイン)は止めない = 公開のページの殻は変わらない。root の `AuthSessionProvider` も `getSessionUser` で読む(守り・loader と 1 回の引きを共有)
- JWT の署名・検証・Cookie 抽出の汎用部分は [lib/jwt](../../../lib/jwt/README.md)
- 自前のパスワードのログイン(`localLogin`、管理者も一般の利用者も)は Firebase なしで完了する。Firebase のサーバー側が未設定(`isFirebaseServerConfigured()` が false)ならカスタムトークンを作らず `firebaseCustomToken: null` を返す
  - 設定済みなら、既定の Firebase アプリをセッションの写しとしてサインインさせるカスタムトークンも返す。使うのは管理者のログイン `useAdminLogin` だけで、一般の利用者は `useFirebaseAuthSync` が取り直す
  - 設定済みでトークンを作れなかった時はログインも失敗する(障害を隠さない)。画面の側のサインインの失敗はログインを止めない

### セッションのクレーム

トークンは 2 つの値を持つ(型は `entities/session.ts`):

- DB の値 `SessionDbValues`(userId・role・status・isDemo・name): リクエストごとに DB から読む。クレームの role 等は信用しない。`SessionUser` はこれと同じ(身元はクレーム idn と運ぶ値、D105)
- 運ぶ値 `SessionCarried`(発行の時に分かった事実、必須 D105。読むのは `getSessionCarried()`、`services/server/session/getSessionUser.ts`):
  - `auth_time` = 認証した時刻(秒)→ `authTime`
  - `amr` = 手段の短い名前の配列 → `methods`。語彙は lib/authBackend の `AUTH_METHODS`: `pwd`(パスワード)・`link`(メールのリンク)・`sms`(電話の確認コード)・`oauth`(外部の提供元)・`token`(発行済みのトークン)
  - `idn` = `{ iss, sub }` → `identity { issuer, subject }` = 身元の一意の鍵(D4)。iss は検証したトークンの iss をそのまま(Firebase = `https://securetoken.google.com/<projectId>`)、自前 = 予約の `"local"`(`LOCAL_AUTH_ISSUER`)、iss の無い手段 = 項目が宣言した固定の文字列。`firebase:` / `line:` のような短い名前は作らない
- 発行する道ごとの値: Firebase のログイン = 照合した ID トークンの時刻(無ければ照合した今)・手段 `pwd`(ほかの手段・分からない手段は 401、`services/server/passwordIdToken.ts`)・身元(`carriedOfVerifiedCredential`)| 本登録の送信 = 登録の券を開いた時刻・券の手段(`sessionMethodOf`)・作った身元 | 自前のログイン = 今・`pwd`・`local` + 自前の身元の subject | デモ = 今・`token`・身元なし(`systemTrustCarried`、身元の証しが無い)
- 必須(D105): `auth_time` と `amr` はどのトークンにも、`idn` はデモ(`isDemo`)以外のトークンに要る。無いトークン(K1 より前に出した物)は検証で落ちて利用者なし = 1 回ログインし直す(notice とメンテの告知に書く)。旧 2 クレームは読まない。ローリングの再発行(`refreshSession(cookies, { user, carried })`)・復帰の後の出し直し(`refreshSessionForUser(cookies, user)`、route は行を渡すだけ)は旧トークンの運ぶ値をそのまま写す(検証できるセッションが無ければ 401、時刻・手段を作らない)

### セッションを出す口

- 受けるのは `BoundIdentity` だけ(作り手 2 つの外の物は 500。失効の境目の比べを飛ばした利用者ではセッションを出せない)
- 順番: ① 状態の分岐 `assertSessionStatus`(`security_locked` / `pending` / `withdrawn` は 403、`inactive` は `requiresReactivation: true`、`suspended` / `banned` はセッションを出して画面が `/restricted` へ)→ ② `userService.updateLastAuthenticated`(最終ログイン・`metadata.loginHistory`・`user_login_events`)→ ③ `issueSessionToken(user, carried, options?)`(`SessionUser` を組み立てて、運ぶ値のクレームと一緒に署名。既定の maxAge は `isDemo` でデモの短い時間 / 通常)→ ④ `issueSessionCookie`
- 拒否(403)なら何も書かない(最終ログインも Cookie も)。Cookie は分岐を通った後でしか出ないので迂回できない
- 退会者(`withdrawn`)は 403 `account_unavailable`(`AccountUnavailableError`、文言 `authConfig.login.texts.accountUnavailable`、D124)。戻るのは登録の券 → 本登録フォームの道だけ(パスワードのログイン・外部の提供元の入口 login も同じ断り、券は開かない)
- 上流のログイン(`firebaseSession`・`localLogin`)と本登録の送信(`signup/submit.ts`、`establishSession`)は `bindVerifiedIdentity` で結んだ身元から、デモ(`demoLogin`)は `trustSystemIdentity` から、`issueBoundSessionToken(identity, { maxAge? })`(route が Cookie を書く形のため、route と service の戻り値は変えていない)。署名の部品 `issueSessionToken` を呼ぶのは `establishSession.ts` と出し直しの `refreshSession` だけ。ローカルログインの状態の分岐は失敗の記録とロックアウトを伴う別の物
- 選んだ実装のパスワードのログイン(`createFirebaseSession`)も最終ログインの更新は `updateLastAuthenticated`(`user_login_events` に行が残る。自前のパスワードのロックの数には触れない)

### 自前のパスワードのロック

`localLogin` だけが使う。決まり = `services/server/lockout/policy.ts`(純粋な判断)、試み 1 回の取引 = `lockout/attempt.ts`、行の読み書き = `connections/store.ts` の `takePasswordAttempt` / `returnPasswordAttempt`。値と意味は `authConfig.authLockout` の型の説明

- 照らす前に 1 回分を取る: 資格の行の鍵を取り、ロック中なら何も書かずに断る。ほかは数を 1 つ足し、線に届いたらロックの期限も同じ取引で書く。照らすのは取引の外
  - 同時に何件来ても、上流の値で照らされるのは最初のロックまでに 5 件、その後はロックが明けるたびに 1 件。線を越えて照らされる物は無い
  - 照らした後に数える形は採らない: 照らす数に上限が無く、間にロックが掛かると正しいパスワードの人も落ちる
- 合った: 数とロックを消す(退会者も)。1 回分を取れた本人は、照らす間にほかの試みがロックを掛けても通る。ロック中に来た本人は待つか、再設定・ほかの方法で入る
- 違った: 取った時に決まった結果で断る。照らす計算が投げた時は取った 1 回を戻す(正しいパスワードを誤りと数えない)
- ロック中の試みは数えず、期限も延ばさない
- 永久の線: 取った時は一時のロックを止めとして書き、誤りと分かってから `userService.lockForSecurity` で移す。線の 1 回を取れるのは 1 件で、移せた時だけ知らせ `auth.accountLocked` を送るので、履歴・監査・知らせは 1 回
  - 行の一時のロックは永久のロックの後も残す(古い状態を読んだ試みの止め)。管理者の解除と再設定が消す
- 一時のロックの知らせ(`lockout/notice.ts`): 誤りと分かった後、数がロックの始まりの線にちょうど等しい時だけ、送り箱に `auth.notifyLoginLocked` を積む。数がその線を通るのは 0 に戻るまでに 1 回なので、知らせも 1 回
  - ロックは照らす前に書き終えているので、積むのは別の取引。積めなくても 403 は変わらない(warn だけ)。押すのは入口の合図で、ログインが投げて終わっても出る。届かなければ定期処理 `outbox-dispatch`
  - 二重の送信の止め: 送信の冪等の鍵 = 送り箱の行の id。送り直しが 409 を受けたら、送信はもう在るので済み。その後の一時の失敗の送り直しは messaging の定期処理が持つ
  - 届ける時に利用者を読み直し、退会・メールなしなら送らない。文はロックが明けた後に届いても正しい書き方にする
- security_locked はロールの区分に関わらず管理者が解くまで断る(一般の利用者でも、管理者が付けたら解くまで)
- 知らないロールは管理者の値(厳しい側)
- 人に見せる時刻(管理者のロックの文・知らせのメール)は `formatDateJa` で日本時間にする

### 自前の資格は 1 人に 1 つ

居る利用者に自前のパスワードを書く道(再設定・管理者の設定・本人の設定と変更・退会者と古い仮の行がメールの登録で戻る時)は、`identity/ownCredential.ts` の `giveOwnCredential`(何人もまとめて持たせる時は、同じ決まりで書き換えない `giveOwnCredentials`)だけを通る

- 守る物は利用者の行の鍵(user の finder `lockUserRow`、`FOR UPDATE`)。取ってから自前の身元を読み直し、在れば使い、無ければ作る。同時に来た 2 つ目は同じ資格を書き換える。本人が初めて決める道だけは 409 `password_exists`
- 一意の制約では守れない: 身元の一意は `(issuer, subject)` で、自前の subject は作るたびに新しい UUID。資格の一意は身元ごと
- 鍵の順は users → 身元 → 許可 → 資格。登録・作成と復元・完全な削除・ロックの解除も users が先。ログインの試みは資格の行だけ、つながりの出し入れは提供元の身元だけを持つので、互いに待ち合わない
- ハッシュは取引の前に作る(計算の間、利用者の行を止めない)
- メールの登録で戻る人(`identity/createWithIdentity.ts`): 持つ身元(自前・以前の土台・外部ログインだけ)によらず同じ道。取引の外ではハッシュを作るだけで、同じメールの確かめはしない(当たるのは本人の行)
  - Gmail の点違いで戻ると `users.email` は入力のアドレスになる。提供元(Firebase)のアカウントを持つ人は、パスワードの前に `credentialOps.setLoginEmail` でログインの名前も替え、意図は行と同じ取引で閉じる(D178)
  - 本登録の取引の中で、行を戻す → 資格を書き換える → ロックを消す。失敗すれば前の資格とロックのまま。確定の後に、そのメールのログインの失敗の数を消す
  - 二重の送信: 同じ券は取引の初めに券を消すので 2 つ目が 400。別の券は利用者の行の鍵で並び、2 つ目は 409

### Firebase のパスワードの持ち込み

`pnpm task auth:firebase-password-import`(引数・鍵の確かめ・結果・画面の文は `scripts/tasks/`、本体は `identity/firebasePasswordImport/`)。Firebase は読むだけ(アカウントの一覧とプロジェクトのハッシュの設定)で、選択表は読まない

- 人は身元の表(このプロジェクトの発行元 × uid)だけで引く。メールは確かめにだけ使う(ログインと同じ `normalizeEmail` の後で比べ、どちらかに無ければ食い違い)
- 移す = ロールの区分が admin でない人の全員で、自前のパスワードがまだ無い人。状態は変えない。凍結中の人(suspended・banned・security_locked)も移し、`movedFrozen` に分ける
- 前に持ち込んだまま本人が使っていない値(`hash_method` = firebase-scrypt)は、Firebase の今の値に合わせる(`refreshed`)。ほかの自前のパスワードには触らない
- 件数: `passwordAccounts` = `moved` + `movedFrozen` + `refreshed` + `unchanged` + `broughtUnchecked` + `notMoved` の和 + `broughtKept` + `failed`。合わなければ失敗で終わる
  - `notMoved` の理由は下の表(上から先に当たる物)
  - `broughtKept` = 前に持ち込んだ人が、今は移さない型。行は触らず、理由は `broughtKeptBy`。`broughtUnchecked` = 比べる鍵が無い(試し走りだけ)
  - 和の外: `withoutPassword`(パスワードの無いアカウント)・`broughtGone`(前に持ち込んだ人のアカウントが Firebase に無い)・`broughtNoPassword`(同じく、パスワードが無くなった)
- 画面だけに出す物: 日本語のまとめ・次の命令・`--show-ids` の `users.id`。タスクの返り値(`task_runs` と JSON の行)は件数だけ
  - id は `runPasswordImport` の `onNotMoved`(数える所で 1 アカウントに 1 回)で集め、旗が無ければ渡さない。`ownPassword` は出さず、`notInDb` は件数だけ。`failed` の人は理由が決まっていないので出ない(打ち直すと決まる)

| 理由 | 意味 | 切り替えた後のその人 | すること |
| --- | --- | --- | --- |
| `sharedUid` | 1 つの uid に利用者が 2 人以上(ふつうは起きない) | 前のパスワードで入れない。再設定のメールで入れる | 身元の行を調べ、正しい 1 人に直してからもう一度打つ |
| `notInDb` | アカウントはあるが、この段階の DB に利用者がいない | この DB では利用者でない | 同じ Firebase を使う別の段階の人か、残り物のアカウント。何もしなくてよい |
| `softDeleted` | 管理者が削除した人 | 入れない(今までと同じ) | 何もしなくてよい。戻す時は管理画面で作り直す |
| `admin` | 管理者 | 管理者は元から自前のパスワードで入る | 何もしなくてよい |
| `withdrawn` | 退会した人 | 入れない(今までと同じ) | 何もしなくてよい。戻れる設定なら、本人が登録し直して新しいパスワードを決める |
| `pending` | 登録の途中の人 | 入れない(今までと同じ) | 何もしなくてよい。本人が登録をやり直す |
| `ownPassword` | 自前のパスワードがもう在る | 自前のパスワードで入れる | 何もしなくてよい。移した人がログインするとここに移るので、後で打つほど増える。失敗ではない |
| `disabledAtFirebase` | アプリでは有効なのに、Firebase で無効 | 前のパスワードで入れないが、再設定のメールで入れてしまう | 止めておく人ならアプリで停止する。入れてよい人なら Firebase で有効に戻してもう一度打つ |
| `emailMismatch` | メールアドレスが Firebase と違うか、どちらかに無い | 前のパスワードで入れない。利用者の行のメールに届く再設定で入れる | 正しい方に合わせてもう一度打つか、再設定を案内する。行にメールが無い人は先にメールを入れる |
| `noReadableHash` | 読めるパスワードが無い(メールのリンクだけで入っていた・別の方式で取り込まれた) | 前のパスワードで入れない | 再設定のメールを案内する |

- 再設定で入れるのは、本登録済みで、メールとパスワードのログイン(`userEmailPassword`)が開いている人(次の節)
- `broughtKeptBy` も同じ理由の名前。前に移したパスワードの行は残る
- 書き方: 200 人の束を 1 つの取引で(`giveOwnCredentials`)。利用者の行の鍵を取ってから読み直し、判断し直して書く。束が失敗したら戻して 1 人ずつやり直すので、1 人の失敗はほかの人に及ばない
- 途中で止まっても、打ち直せば済んだ人は `unchanged` になって続きから進む。失敗が残れば、件数つきの失敗で終わる
- 厳しいメンテの中でも、`--apply` の資格を書く取引だけは書ける(`allowFrozenWrites("firebase-password-import")`)
- 1 人ごとの監査の行とメールは無い(実行の記録 `task_runs` に、だれが・いつ・件数が残る)
- 時間の目安: 束 1 つが約 3 秒(DB との往復が約 170 ms の所で測った)。12,000 人で約 4 分の見積もり

### 以前の土台の人(口 auth を local に移した後)

前の実装(Firebase)のアカウントを持ち、自前のパスワードをまだ持たない人。判断は `identity/formerAccount.ts` の 1 か所で、Firebase を呼ばず、鍵も要らない

| 入口 | 答え |
| --- | --- |
| ログイン | 401 `wrong_password`。失敗に数え、監査の理由は `own_password_unset`。資格の行が無いのでロックは無い |
| パスワードを忘れた → 再設定 | リンクを送り、自前の身元と資格を作ってログインさせる |
| マイページ | 『パスワードを設定』(変更は 400 `no_password`) |
| 管理者の設定 | できる(要約の `canSetPassword`) |
| 新規登録の重複の確かめ | 手段 `password`(パスワードでログイン) |
| 退会した後のメールの登録 | 普通の本登録と同じ画面。同じ利用者に戻り、自前の身元と資格ができる |
| 最後のログインの方法の数え | 前の身元は数えない。LINE などが残る 1 つなら解除できない(409・`soleLogin`) |
| Firebase の ID トークン | 401(口の local は受けない)。前のパスワードでは、再設定の前も後も入れない |

- 前の実装の身元の行は残す。前のアカウントにパスワードが在ったか(中の Google だけだったか)は Firebase に聞かないと分からないので、どちらも同じに扱う
- 発行元が前の土台の物かは `identity/formerBase.ts` の `isFormerBaseIssuer` だけが決める(人の判断と、最後のログインの数えが読む)
- 退会者・仮登録・論理削除の人、LINE・X・Google の直接のログインだけの人は当てはまらない
- スイッチ `userEmailPassword` が切の一般の利用者は、ログインも再設定も `account_not_found`
- 前の土台のハッシュを後から取り込む道具は、もう在る自前の資格を上書きしない(本人がここで決めたパスワードを古い物に戻さない)

### 物理削除で消す提供元のアカウント

1 つのアカウントを消す仕事は 1 つだけ。積むのは `plugs/userLifecycle/providerAccount.ts`(節目 hardDeleting、行の削除と同じ取引)。

| 仕事 | 相手 | 積む時 |
|---|---|---|
| `auth.deleteAccount` | 選んだ実装のアカウント(`providerAccountOf`) | 口 auth が local でない |
| `auth.deleteFormerAccount` | 以前の Firebase のアカウント(身元の行の uid、users.id と同じ物を除く) | 口 auth が local で、前の Firebase の設定が残っている |
| `auth.deleteCustomTokenAccount` | セッションの写し(uid = users.id) | Firebase の鍵がある(口に依らない) |

- 電話番号の確認で出来た一時のアカウントはここに無い(確認の口が自分で消す)
- `auth.deleteFormerAccount` だけが走る時に持ち主を見る: 身元の行が消えた後に、同じ外部アカウントを別の人が持っていることがある。写しの uid は本人の id なので要らない
- 読むのは `listIdentitiesOfUser`。`formerAccountOf` は退会・論理削除の人を断るので、ここでは使えない

### 自前のログインの回数の制限

`services/server/loginLimit.ts`。ロックが 1 つのアカウントへの当て推量を止め、こちらは無いメールと多くのアカウントへの試しを止める

- 利用者を読む前に 3 つの上限を読み(`peekRateLimit`)、失敗の後に数える(`consumeRateLimit`)。同じ IP を使う人どうしが正しいログインで止め合わない
  - 数える: アカウントなし・以前の土台の人・使えないロール・仮登録・パスワード違い(ロックになった 1 回も)
  - 数えない: 成功・ロックの断り・この制限の断り・形の誤り・退会者の正しいパスワード・照らす計算の失敗
- 数えた時に上限へ届いていても、その 1 回は失敗の理由のまま答える。同時に来た試みは、届く直前の上限を越えて通り得る(1 つのアカウントで照らす数はロックが抑える)
- メールの数は、パスワードが合った時と `setAccountPassword`(再設定・本人の変更・管理者の設定)で消す。消さないと、本人の成功でロックの数だけが戻り、攻撃者の失敗が積もって本人が断られる。IP とサブネットの数は消さない
- 数える・消すの失敗は warn だけで、ログインと再設定の答えを変えない
- 鍵にメールと IP をそのまま残さない(lib jwt の `keyedHash`)。メールは `normalizeEmail`、サブネットは lib request の `subnetOf`(IPv4 /24・IPv6 /64)
- IP が取れない時は IP もサブネットも `"unknown"` になり、取れない人の全員で 15 分に 20 回を分け合う(API の Factory の制限と同じ扱い)

### 資格の操作の照合

- 自前(local)の実装は意図を積まない: 作る時は ② で何も書かず(id とハッシュだけ)、③ の取引が自前の身元・login の許可・パスワードの資格を書く。② と ③ の間で止まっても何も残らないので照合の相手は無い

- ②と③の間で止まった意図(`pending` のまま 15 分)は cron `auth-intent-reconcile`(15 分ごと、締切つきの束 `runBudgetedBatches`)が提供元と DB を見比べて閉じる。DB が正(`services/server/credentials/reconcile.ts`)
- `create_account`: その id を持つ users の行が在れば `done`、無ければ提供元のアカウントを消して `compensated`(id を足す前に止まった意図は目標のメールで提供元を引く)
- `set_login_email`: 提供元をその利用者の DB の値にして `done`(行が無ければ `failed`)| ログインの電話の意図(積む操作は無く、残った行だけ): 提供元も利用者の行も見ずに `done`| `set_password`: DB に見比べる値が無いので `failed`
- 1 件の失敗は記録して次へ(その意図は `pending` のまま次の回に拾う)
- 閉じた意図は作ってから 30 日で増設点 expiryRules の項目 `plugs/expiryRules/authIntentsPrune.ts`(`pii: true`、cron `expiry-prune`)が消す

### 身元と用途の表(02-4 で置き、02-5 からログインの道が読み書きする)

列・鍵は各登録の `entities/<登録名>/drizzle.ts` の頭の説明。どれも uuid の主キー(提供元の情報だけ (identity_id, item) の複合)と timestamptz:

- `auth_identities`(authIdentity): 利用者 × 身元 (issuer, subject)。一意 (issuer, subject)、利用者に 0..n。メール・表示名は持たない
- `auth_password_credentials`(authPasswordCredential): 身元 "local" 1 つに 1 行のハッシュと一時のロックの 3 列(自前のログインが読み書きする)。`hash_method` = 方式の名前 argon2id(今作る形)| scrypt(古い形)| firebase-scrypt(Firebase から持ち込んだ形)、書く時に lib passwordHash の `passwordHashMethodOf` がハッシュの形から決める(知らない形は書く前に投げる)
  - 書き換え: 自前のログイン(`localLogin.ts`)だけが、ログインが全部通った後に、古い形・Firebase の形・弱い強さ(`needsRehash`)のハッシュを今の形に替える。照合したハッシュのままの時だけ書き(`replacePasswordHash`)、失敗は記録してログインは通す
  - 照合: 保存の値は lib authBackend の `verifyOwnPassword` だけで照らす(Firebase の形が要る鍵をそこが渡す)。鍵の入れ忘れ・違う鍵は投げる: ログインは取った試しを戻し、失敗に数えず、一般の障害の文で答える
- `auth_use_grants`(authUseGrant): 身元 × 用途(login・notify・API …)の許可。一意 (identity_id, use)
- `auth_provider_keys`(authProviderKey): 身元 × 鍵の枠のトークン。値は `@/lib/crypto` の暗号だけを通す。一意 (identity_id, slot)
- `auth_provider_infos`(authProviderInfo): 身元 × 項目の名前の値(jsonb)。メール・画像は入れない
- `auth_registration_tickets`(authRegistrationTicket): 登録の券(値はハッシュだけ、users への FK なし)。期限切れは expiryRules の項目 `registrationTicketsPrune`(`pii: true`)が消す
- `auth_verification_links`(authVerificationLink): 確かめのリンク(signup | reset | email_change、値はハッシュだけ、1 回だけ)。期限切れは使った行も expiryRules の項目 `verificationLinksPrune`(`pii: true`)が消す
- 動いている間の読み書きはただ 1 か所 `services/server/connections/store.ts`(身元を結ぶ・別の利用者の身元は 409・許可・鍵(暗号)・情報の入れ物(届いた項目だけ、項目ごとの写した時刻)・鍵の取り消しの印)

### 宣伝の同意

- 本登録フォームの宣伝の同意は受け口 `signupConsents` の messaging の項目 `marketingConsent`(Extension)。門 `messagingPromotionEmail` が開いている間だけ(項目の `isActive()`)上流のフォームがチェックを 1 つ出し(文 = 項目の `label`、既定は外れ・規約とは別)、`consents.marketingConsent` を送る。記録は messaging の宣伝のメールの同意(履歴のラベル = 設定の文、D110 D234)
- 退会者の戻りは前の同意を引き継がず新しく聞く(D63 (3))

### メール + パスワードの入切(D141 D142)

- 判断は `services/server/emailPassword.ts` の 1 か所: `emailPasswordOpenFor(role)` = 区分 admin か、スイッチ `authConfig.userEmailPassword` が入 / `ownPasswordOpenFor(role)` = 区分 admin か、口 auth が local でスイッチが入 / `emailSignupOpen()` = スイッチだけ(新規登録は一般の利用者を作る)
- パスワードの置き場は選んだ口 auth の実装(`authBackendStatus.selected`): local = 全ての区分が自前の資格(`POST /api/auth/local/login`)、firebase = 管理者だけ自前、一般の利用者は Firebase のパスワード(`POST /api/auth/firebase/login` の手段 pwd)
- 切の時に断る所: 自前のログイン(今までの 403、監査の理由 `not_admin_role`)・Firebase のログイン(手段 pwd だけを受ける。状態の判断の後、何も書かずに 403 `email_password_closed`)・`POST /api/auth/links/signup` と券の見せ方・送信のメールの券(403 `email_password_closed`、設定の断りなので登録の失敗の監査に数えない)・忘れた / 再設定(持たない人と同じ 404 `account_not_found`、送らない。区分を明かさない)・本人のパスワードの設定 / 変更(403 `email_password_closed`)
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
  - 口 auth が `firebase` でない時、既定の Firebase アプリのサインインはセッションの写しだけになる。口のログアウトは Firebase に触れず、サインインはブラウザに残る
  - そこで同じフックが合わせる: uid がセッションの `userId` と違えば外して入り直し、セッションが無ければ外す(前の人の身元、管理者なら `admin` のクレームを次の人に渡さない)
  - 違うかを見るのは、そのタブのセッションが決まった時(開いた時・利用者が替わった時)の 1 回だけ。サインインは同じブラウザの全部のタブが共有し(indexedDB)、開いたままのタブのセッションはほかのタブのログインに付いて来ないので、後から来たサインインを外すと、外すタブと入り直すタブが終わりなく争う
  - サインインが消えた時の入り直しは、セッションのあるタブがいつでも行う(失敗したら次に状態が変わるまで繰り返さない)
  - 同期の途中で利用者が替わったら(ログアウトなど)、前の人では入らない。入った後なら外す。次の人の確かめは前の同期を待たない
  - 口 auth が `firebase` の時は触らない(提供元のログインの uid は `users.id` と違い、ログアウトは口が行う)
