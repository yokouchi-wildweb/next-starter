// src/config/domains/phoneVerification.config.ts
// 電話番号の確認でコードを送る前の守りの上書き(持ち主 src/domains/core/phoneVerification/config.ts だけが読む)。値はリテラルで書く。キーと既定: 持ち主の config.ts
// 例: 日本と台湾の番号に送る `export default { allowedCallingCodes: ["81", "886"] } satisfies PhoneVerificationOverride;`(国番号の一覧は丸ごと置き換わる)
import type { PhoneVerificationOverride } from "@/domains/phoneVerification/config";

export default {} satisfies PhoneVerificationOverride;
