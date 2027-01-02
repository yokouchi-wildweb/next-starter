# authBackend — ログインの土台

## Overview

- ドメイン認証(`src/domains/core/auth`)が使う、DB を持たない部品の置き場。持つ物は 3 つ
  - 外部の提供元(LINE・X・Google 等)の項目の増設点 `connectionProviders`: ログインとつなぐ用途(通知・API)とその開始(OAuth)はこの点の項目だけを通る(D106)。項目は提供元と話すだけで DB を持たない(身元・用途の許可・鍵の書き込み・利用者の作成・セッションはドメイン認証)。上流の項目は `line`(lib line)・`x`(lib x)・`google`(lib google)
  - 自前のパスワードの照合 `verifyOwnPassword`: Firebase から持ち込んだハッシュが要る鍵を `@/lib/firebase` の設定から渡すただ 1 か所。ハッシュの計算は `src/lib/passwordHash`
  - 身元の言葉: 発行者の字面(`LOCAL_AUTH_ISSUER`・`firebaseAccountIssuer`・`accountBaseOf`)・手段の名前(`AUTH_METHODS`)・確かめた資格の型(`VerifiedCredential`)
- 利用者のパスワードは自前だけで、持ち主を選ぶ口は無い。Firebase・Supabase の中のパスワードや外部ログインの機能は使わない
- 電話番号は持たず、書かず、結ばない: 番号は利用者の表だけが持ち、確認は別の口(`src/lib/phoneVerificationBackend`)
- `@/domains` も `@/config` も読まない
- 使う時の決まりは札 .claude/rules/items/lib/authBackend.md にある

## Usage

### 自前のパスワードを照らす

```ts
import { verifyOwnPassword } from "@/lib/authBackend/server";

// hash = 資格の表の値。違えば false、鍵の入れ忘れ・違う鍵などこちらの誤りは投げる
const ok = await verifyOwnPassword(password, hash);
```

### 提供元の項目を読む

```ts
// route・wiring の呼び手だけが読む(ドメインは wiring を読まない)。ドメイン認証のサービスへ引数で渡す
import { connectionProviderRegistry } from "@/wiring/authBackend";

const provider = connectionProviderRegistry.find("google"); // 名前 = 項目のファイル名。無ければ null(呼び手が 404 などに)
// 1 回の許可で用途を幾つも頼む: 呼び手が用途ごとの buildRequest を合わせた要求(範囲は和・値は鍵ごと)を渡す。送り出すのは呼び手
const url = await provider.start.authorizationUrl(state, nonce, redirectUri, codeChallenge, { scopes: ["openid", "profile", "email"] });
const identity = await provider.verify({ code, nonce, redirectUri, codeVerifier, uses: ["login", "notify"] }); // 頼んだ用途の並び
// { issuer, subject, email, emailVerified, displayName, authTime, received, grantedScopes, keys }
const byIssuer = connectionProviderRegistry.findByIssuer("https://access.line.me");
const buttons = connectionProviderRegistry.list().map(({ name, label }) => ({ name, label })); // 画面へは loader で名前と表示名だけ
```

## API

### 自前の照合と身元の言葉

- `verifyOwnPassword(password, hash)` → 真偽。鍵の誤りは false ではなく投げる(`FirebaseScryptKeysError`)
- `LOCAL_AUTH_ISSUER` = `"local"`(自前の身元の発行者)、`firebaseAccountIssuer(projectId)` = `https://securetoken.google.com/<projectId>`
- `accountBaseOf(issuer)` → `"local"` | `"firebase"` | null: 身元の発行元が自前か、自前のパスワードに移る前の Firebase のアカウントか。字面だけで決め、env・SDK・提供元は読まない。外部の提供元(LINE・X・Google)と知らない発行元は null
- `VerifiedCredential` = `{ accountId, email, authTime, issuer, method }`(authTime = 提供元でログインした秒、無ければ null。issuer = 提供元のトークンの iss をそのまま、自前は `"local"`。(issuer, accountId) が身元の一意の鍵。method = `AuthMethod`(`AUTH_METHODS` = pwd / link / sms / oauth / token)、分からなければ null)
- 誤り `AuthCredentialRejectedError`: 資格が通らない(事実だけ。利用者への文言と状態コードは呼び手が決める)。元の誤りは `cause`

### 提供元の項目の増設点 connectionProviders

- 項目 `ConnectionProviderItem`(`<lib>/plugs/connectionProviders/<名前>.ts` の `export const provider`、型は `./points`)
  - `issuer`: 身元の発行者の字面(ID トークンの iss、証しが oauth2 の提供元は項目が宣言する変わらない字面、D4)。項目どうしで重ならない
  - `label`: 画面のボタンなどに出す名前
  - `isConfigured?()`: 鍵・秘密の値が揃っているか。false の項目は読み手の `list` / `find` / `findByIssuer` に出ない(開始・戻りは 404、画面にボタンが出ない)。省略 = いつも true
  - `proof`: 身元の証し方 `{ kind: "oidc" }`(ID トークンの検証、`@/lib/oidcVerify`)| `{ kind: "oauth2" }`(サーバーでコードの交換 + PKCE + state + 利用者の API で subject)| `null`(証しが無い)
  - `uses`: 出せる用途の名前(`login`・`notify`・`api` …)。証しが null の項目は `login` を並べられない(結び目が作る時に投げる = 起動・テストで止まる)
  - `buildRequest(use)` → `{ scopes, params? }`(用途ごとの範囲と提供元の値。LINE の `bot_prompt` など。uses に無い用途は投げる)
  - `keySlots`: 鍵の枠(鍵を持たない提供元は `[]`)、`revoke?(key)`: 鍵を提供元の側で取り消す(取り消しの無い提供元は省く)、`refresh?(key)` → `ConnectionKey`: 期限の切れた鍵をリフレッシュトークンで取り直す(新しいリフレッシュトークンが返らなければ元の物を残す。取り直せない = `AuthCredentialRejectedError`。auth の公開の読み口 `readKey` が呼ぶ。取り直しの無い提供元は省く)
  - `inAppBrowserUsable`: アプリ内ブラウザで使えるか(D64 (2)。Google は false)
  - `start.authorizationUrl(state, nonce, redirectUri, codeChallenge, request)` → 認可の URL(文字列か Promise)。`codeChallenge` = PKCE の S256 の値(呼び手が作る)、`request` = 頼む用途の要求を呼び手(ドメイン認証の組の一覧 `requestOf`)が合わせた物(`{ scopes, params? }`、項目はそのまま URL に載せる)
  - `webhook?`(出来事の通知を受ける提供元だけ、D54 (6)): `{ isConfigured?(), verify(rawBody, headers) → boolean, decode(rawBody) → ConnectionEvent[] }`
    - `ConnectionEvent` = `{ issuer, subject (主の無い出来事は null), eventId, kind (提供元の語), occurredAt, payload (提供元の形のまま) }`。(項目の名前, eventId) が受け取りの記録の一意の鍵
    - `isConfigured` はログインの `isConfigured` と別(通知だけ使う fork も受けられる)。受け口・記録・処理の項目はドメイン認証(`/api/webhook/[provider]`、増設点 `connectionEvents`)
  - `verify({ code, nonce, redirectUri, codeVerifier, uses })` → `ConnectionIdentity`(`uses` = 1 回の許可で頼んだ用途の並び: 項目は用途ごとに読む物・返す鍵をこれで決める) = `{ issuer, subject, email, emailVerified, displayName, authTime, received, grantedScopes, keys }`(`received` = 届いた情報の項目(OIDC の標準の名前、メール・画像は入れない)、`keys` = 鍵の枠に入れる `{ slot, accessToken, refreshToken, expiresAt }`(暗号にして書くのは呼び手)。通らなければ `AuthCredentialRejectedError`)
- 読み手 `ConnectionProviderRegistry` = `{ list(), find(name), findByIssuer(issuer), isKnown(name), findWebhook(name), listWebhooks() }`(list / find / findByIssuer は設定の揃わない項目を出さない。isKnown は設定に依らず結んだ項目か。findWebhook / listWebhooks は webhook が在り `webhook.isConfigured` の通る項目、ログインの設定に依らない)、返す項目 `ConnectionProvider` = 項目 + `name`(ファイル名)
- 結び目の作り手 `wireConnectionProviders({ connectionProviders })`(入口 `.`)。生成物 `src/wiring/authBackend.ts` が門番で絞った一覧を渡し `connectionProviderRegistry` を出す。宣言の誤りを並べる `connectionProviderProblems` も同じ所

### 入口

- `./server`: 照合・身元の言葉・誤り・提供元の項目の型
- `.`: 提供元の項目の結び目の作り手 `wireConnectionProviders`(生成物 `src/wiring/authBackend.ts` が読む)
- `./points`: 型だけ(項目を書く lib が読む)

## Extension

- 提供元を足す: 自分の lib の `plugs/connectionProviders/<名前>.ts` に `export const provider: ConnectionProviderItem`(型は `@/lib/authBackend/points`)を置き `pnpm generate extensions`
  - lib の plugs にだけ置く(ドメインには置かない)。DB を読み書きしない、受け取った値を確かめて身元を返すだけ。ID トークンの検証は `src/lib/oidcVerify` を使える
  - 鍵・秘密の値は自分の lib の config の値のファイルから読む(lib は process.env を読まない)

## Verification

- `pnpm test src/lib/authBackend/connectionProviders/registry.test.ts`(提供元の項目の読み手: 名前・issuer で引く・並び・設定の揃わない項目を出さない・issuer の重なり・証しの無い login・webhook の引き方)
