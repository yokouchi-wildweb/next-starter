// src/config/domains/auth.config.ts
// 認証の設定の上書き(持ち主 src/domains/core/auth/config.ts だけが読む)。値はリテラルで書く。キーと既定: 持ち主の config.ts
// ログインの入口(画面に出す順): `export default { loginEntries: ["line", "google"] } satisfies AuthOverride<Extra>;`
// Firebase の OAuth を小窓で: `export default { oauthFlow: "popup" } satisfies AuthOverride<Extra>;`
// 自前のパスワードで一般の利用者も入れる: `export default { ownPasswordRoleCategories: ["admin", "user"] } satisfies AuthOverride<Extra>;`
// 外部ログイン: `export default { sameEmailPolicy: "separate", loginMethodWithdrawn: "refuse", loginMethodDisplayNames: { line: "LINEユーザー" } } satisfies AuthOverride<Extra>;`
// 外部の提供元のつながり(提供元 × 用途の入切と求める情報): `export default { connections: { x: { login: { enabled: true } }, line: { notify: { enabled: false } } } } satisfies AuthOverride<Extra>;`
// アプリ内ブラウザの案内の帯を出す・文言を変える: `export default { inAppBrowser: { banner: true, texts: { reopenLabel: "ブラウザで開く" } } } satisfies AuthOverride<Extra>;`
// 自分の鍵を足す: 下の Extra に `<鍵>: <型>` を足し、値を書く(authConfig.<鍵> で読める)
import type { AuthOverride } from "@/domains/auth/config";

export type Extra = Record<never, never>;

export default {} satisfies AuthOverride<Extra>;
