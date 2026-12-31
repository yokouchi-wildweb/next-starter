// src/config/domains/auth.config.ts
// 認証の設定の上書き(持ち主 src/domains/core/auth/config.ts だけが読む)。値はリテラルで書く。キーと既定: 持ち主の config.ts
// ログインの入口(画面に出す順、提供元の項目の名前。既定 [] = 使える組の全部): `export default { loginEntries: ["line", "google"] } satisfies AuthOverride<Extra>;`
// 一般の利用者にメール + パスワード(ログイン・メールでの登録・再設定・パスワードの設定 / 変更)を使わせない(管理者は使える): `export default { userEmailPassword: false } satisfies AuthOverride<Extra>;`
// 退会した人が戻った時に断る: `export default { withdrawn: "refuse", withdrawnRefusal: { message: "退会済みのため利用できません。お問い合わせください。", contactPath: "/support" } } satisfies AuthOverride<Extra>;`
// 外部の提供元のつながり(提供元 × 用途の入切と求める情報): `export default { connections: { x: { login: { enabled: true } }, line: { notify: { enabled: false } } } } satisfies AuthOverride<Extra>;`
// 連携サービスの一覧に提供元の側の名前を出さない(提供元だけを出す。日付は出さない): `export default { connectionsDisplay: { showNames: false } } satisfies AuthOverride<Extra>;`
// アプリ内ブラウザのログインの案内の文言を変える(ページ全体の帯は src/config/layout/root.config.ts): `export default { inAppBrowser: { texts: { reopenLabel: "ブラウザで開く" } } } satisfies AuthOverride<Extra>;`
// ログインの失敗・ロックの文言を変える: `export default { login: { texts: { locked: "{minutes}分後にお試しください。" } } } satisfies AuthOverride<Extra>;`
// 自前のパスワードのロック(ロールの区分ごと。管理者の永久のロックをやめる・一般の利用者の待ち時間を変える): `export default { authLockout: { admin: { permanentLockThreshold: null }, user: { shortLockDurationsSeconds: [60, 600] } } } satisfies AuthOverride<Extra>;`
// マイページのアカウント・連携サービスの文言を変える: `export default { account: { texts: { emailSubmitLabel: "送信" } }, connectionsDisplay: { texts: { connectLabel: "連携" } } } satisfies AuthOverride<Extra>;`
// /entry(事前登録)から来た人のようこその文言・行き先を変える: `export default { signup: { entryWelcomeDestination: "/news", texts: { entryWelcomeTitle: "事前登録ありがとうございます" } } } satisfies AuthOverride<Extra>;`
// 本登録フォームの進み具合の段の見出しを変える: `export default { signup: { texts: { stepIdentityLabel: "メール認証", stepFormLabel: "基本情報設定" } } } satisfies AuthOverride<Extra>;`
// 確かめのリンク・登録の券の寿命と回数: `export default { links: { ttlMinutes: 30, perEmail: { windowSeconds: 3600, limit: 3 } }, registrationTicket: { ttlMinutes: 30 } } satisfies AuthOverride<Extra>;`
// 自分の鍵を足す: 下の Extra に `<鍵>: <型>` を足し、値を書く(authConfig.<鍵> で読める)
import type { AuthOverride } from "@/domains/auth/config";

export type Extra = Record<never, never>;

export default {} satisfies AuthOverride<Extra>;
