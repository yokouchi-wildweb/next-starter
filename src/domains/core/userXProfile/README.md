# userXProfile

## Overview

- X の API の用途 `api`(本人の代わりに X の API を呼ぶ)の置き場。動いている間に読み書きする表は持たない: X のユーザー ID は auth の身元の行(`auth_identities` の subject)、鍵は auth の `auth_provider_keys`(暗号にして)、名前・ユーザー名は auth の `auth_provider_infos`
- 古い表 `user_x_profiles` の宣言(`entities/**`、`registered: false`)だけは 02-9 の形のまま残る(D121)。読むのは auth の切り替えの埋め戻し・確かめだけ(行を身元・用途 api の許可・鍵・情報へ写す)。消すのは計画書 03
- 入口 `userXProfileService`(`@/domains/core/userXProfile/services/server/userXProfileService`)。読むのは auth の公開の口(`readKey`・`readInfos`・`identityFor`・`findByIdentity`)と lib x の `xConnectionProvider`・クライアントだけ
- 用途の項目 `plugs/connectionUses/api.ts`: label『X への投稿』(連携サービスの行・解除の確認に出る)、頼む情報 `name`・`preferred_username`、鍵の枠 `oauth2`、1 人 1 つ。`granted` / `removed` は何もしない(鍵の書き込み・取り消しと監査は auth)
- 機能のルール `userXProfile`(`src/featureGate/rules/userXProfile.ts`): 住所は持たず、ドメイン(= 用途の項目 + サービス)を開ける。既定は閉。fork が開ける値は `src/config/featureGate/switches.config.ts`

## Usage

### つなぐ・外す

- つなぐ: `GET /api/auth/connections/x/start`(ログイン中だけ。用途はクエリに無い。URL は `connectionStartUrl("x", { redirectAfter? })`、`@/domains/core/auth/services/client/connectionStartUrl`)→ X の認可 → `/api/auth/connections/x/callback`。X Developer Portal のコールバック URL はこれ。つながりは提供元ごとに 1 つで、開いた用途(api を含む)を全部許す
- 外す: `DELETE /api/me/connections/x`(その提供元の用途を全部外す。画面 `/mypage/connections`)。鍵は auth が使えない印を付け、送り箱 `auth.revokeProviderKey` で X の側を取り消す
- 流れ・失敗の `connection_error`: `src/domains/core/auth/README.md` Usage「外部の提供元のつながり」

### その利用者として X の API を呼ぶ

```ts
import { userXProfileService } from "@/domains/core/userXProfile/services/server/userXProfileService";
import { postTweet } from "@/lib/x";

const { client, account } = await userXProfileService.getValidClient(userId);
await postTweet(client, "当選おめでとうございます！");
```

- 期限切れの鍵の取り直しと書き戻しは auth の `readKey` がする(呼び手は何もしない)
- 自分で取り直した鍵は `updateTokens` で書き戻す

## API

- `getValidClient(userId)` → `{ client: TwitterApi, account: XAccount }`。用途 api でつないでいない = `DomainError` 400『X 連携されていません』(`X_NOT_CONNECTED_MESSAGE`)
- `updateTokens(userId, { accessToken, refreshToken?, expiresAt })` → void。`expiresAt` = ミリ秒・`Date`・null。`readKey` の `save` で書き戻す(つないでいない・外された鍵 = 400)
- `findByUserId(userId)` → `XAccount | null`(X の身元が無ければ null)
- `findByXUserId(xUserId)` → `XAccount | null`(その X の身元の持ち主が居なければ null)
- `XAccount` = `{ userId, xUserId, username, name }`: `xUserId` = 身元の subject、`username` = 情報 `preferred_username`(届いていなければ null)、`name` = 情報 `name`
- 定数: `X_API_USE`(`"api"`)・`X_NOT_CONNECTED_MESSAGE`

## Internals

- 本体は `services/server/xAccount.ts` の `createXAccountService(deps)`(依存 = 鍵・身元・持ち主・情報・クライアントの作り手を渡す)。本物の束は `userXProfileService.ts`(auth の公開の口と lib x)
- `getValidClient`: `readKey`(利用者 × `xConnectionProvider` × 用途 api)→ 身元の subject → 情報 → `createXOAuth2UserClient(accessToken)`
- 鍵の取り直し: auth の `readKey` が期限(60 秒の余裕)を見て X の項目の refresh で取り直し、行を押さえた取引で暗号にして書き戻す

## Verification

- `services/server/xAccount.test.ts`(偽の依存で getValidClient・updateTokens・findByUserId・findByXUserId)

## Related

- X のライブラリ・提供元の項目 x: `src/lib/x/README.md`
- つながりの流れ・公開の読み口: `src/domains/core/auth/README.md`
