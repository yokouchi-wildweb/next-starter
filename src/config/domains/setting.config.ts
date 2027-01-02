// src/config/domains/setting.config.ts
// 設定ドメインの設定の上書き(持ち主 src/domains/core/setting/config.ts だけが読む)。値はリテラルで書く。キーと既定: 持ち主の config.ts
// メンテナンス中に通す画面と API を変える(上流の初期値に足す物・外す物だけを書く):
//   `export default { maintenance: { pages: { add: ["=/news"] }, apis: { add: ["POST /api/contact"], remove: ["POST /api/auth/logout"] } } } satisfies SettingOverride;`
//   書き方と例(登録を開ける等): src/domains/core/setting/README.md「メンテナンス中に通す画面と API」
import type { SettingOverride } from "@/domains/setting/config";

export default {} satisfies SettingOverride;
