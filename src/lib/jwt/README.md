# JWT ユーティリティ

## Overview

- JWT の署名・検証・Cookie 抽出の薄いラッパー。入口 `@/lib/jwt`
- ドメイン固有のスキーマを注入する汎用 API なので、クレームの正規化は呼び手が行う
- 使う時・直す時の決まりは札 .claude/rules/items/lib/jwt.md にある。この README は使い方と仕組み
- 呼び手は auth のセッションの層(`src/domains/core/auth/services/server/session/` など)。API ルートの主体は Factory の `ctx.user`(CLAUDE.md API_ROUTES principal)

## Usage

### 署名

```ts
import { signUserToken } from "@/lib/jwt";
import { SessionUserSchema, carriedToClaims } from "@/domains/auth/entities/session";

const sessionUser = SessionUserSchema.parse({
  userId: "user_123",
  role: "admin",
  status: "active",
  isDemo: false,
  name: "管理者ユーザー",
});

const { token, expiresAt } = await signUserToken({
  subject: sessionUser.userId,
  claims: {
    role: sessionUser.role,
    status: sessionUser.status,
    isDemo: sessionUser.isDemo,
    name: sessionUser.name,
    // 運ぶ値(必須): auth_time = 認証した時刻(Unix 秒)・amr = 手段・idn = 身元 { iss, sub }(デモのトークンだけ載せない)
    ...carriedToClaims({
      authTime: Math.floor(Date.now() / 1000),
      methods: ["pwd"],
      identity: { issuer: "local", subject: "<自前の身元の id>" },
    }),
  },
});
```

### 検証

```ts
import { verifyUserToken } from "@/lib/jwt";
import { SessionUserSchema, TokenPayloadSchema } from "@/domains/auth/entities/session";

const result = await verifyUserToken(token, {
  claimsParser: (claims) => {
    const candidate = {
      ...claims,
      sub: claims.sub ?? "",
    };

    // auth_time / amr は必須、idn は isDemo の時だけ省ける(無いトークンは失敗 = 無効)
    const parsed = TokenPayloadSchema.safeParse(candidate);

    if (!parsed.success) {
      return null;
    }

    return SessionUserSchema.parse({
      userId: parsed.data.sub,
      role: parsed.data.role,
      status: parsed.data.status,
      isDemo: parsed.data.isDemo ?? false,
      name: parsed.data.name ?? null,
    });
  },
});

if (result) {
  console.log(result.subject); // => "user_123"
  console.log(result.claims);  // => SessionUser 型
}
```

## API

- `signUserToken({ subject, claims, options? })` → `{ token, expiresAt, payload }`(`expiresAt` は `Date`)。`claims` はそのままペイロードに入るので、ドメイン固有の情報を足せる。`options.maxAge`(秒、既定 `SESSION_DEFAULT_MAX_AGE_SECONDS`)・`options.issuedAt`
- `verifyUserToken(token, { claimsParser?, currentDate? })` → `{ subject, claims, expiresAt } | null`。署名と有効期限を確かめ、`claimsParser` でドメイン固有の型へ正規化した結果を返す。`claimsParser` が `null` を返すとトークンは無効。token が空・検証の失敗も `null`(投げない)
- `parseSessionCookie(source, cookieName?)` → Cookie ヘッダーの文字列か `RequestCookies` / `ResponseCookies` 相当からセッショントークン値を取り出す(無ければ `null`)
- `getAuthJwtSecret()` → 署名の鍵。環境変数 `AUTH_JWT_SECRET` を読み、空なら投げる(1 プロセスで覚える)
- `keyedHash(label, value)` → 署名の鍵を使う HMAC-SHA256(16 進)。取りうる値が少ない物(メール・電話番号・IP・短いコード)を比べる・数えるためだけに残す時に使う。`label` = 用途の札 `"<地区>.<用途>"`(用途ごとに別の値になる)。鍵を替えると残した値とは一致しなくなる
- 定数: `SESSION_COOKIE_NAME`・`SESSION_DEFAULT_MAX_AGE_SECONDS`(設定の値)・`SESSION_JWT_ALGORITHM`(`"HS256"`)
- 型: `SignUserTokenParams` / `SignUserTokenOptions` / `SignUserTokenResult` / `VerifyUserTokenOptions` / `VerifyUserTokenResult` / `SessionTokenClaims`・`JwtConfig` / `JwtOverride`

- セッションのクレーム(auth が決める。この lib は中身を見ない): DB の値 `role`・`status`・`isDemo`・`name` と運ぶ値 `auth_time`(必須)・`amr`(必須)・`idn`(必須、デモのトークンだけ無し)。`TokenPayloadSchema` が知らないクレームは読まない(D105)。詳細: `src/domains/core/auth/Internals.md`「セッションのクレーム」

## Extension

- 上書き `src/config/lib/jwt.config.ts`(`@lib-config/jwt`): `cookieName`(既定 `"__session"`)・`defaultMaxAgeSeconds`(既定 7 日)。キーと既定は `config.ts`
- 外部サービスのセットアップ定義(lib setup の増設点 `setupServices`): `plugs/setupServices/jwt.ts`。字面だけ、一覧は生成物 `src/wiring/setup.ts`

## Related

- セッションの読み方: `src/domains/core/auth/Internals.md`
