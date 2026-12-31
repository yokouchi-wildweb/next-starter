// src/config/lib/phoneVerificationBackend.config.ts
// 電話番号の確認でサーバーから送る文の設定の上書き(@lib-config/phoneVerificationBackend)。キーと既定: src/lib/phoneVerificationBackend/config.ts
import { business } from "@/business";
import type { PhoneVerificationBackendOverride } from "@/lib/phoneVerificationBackend";

export default {
  serviceName: business.serviceNameShort,
} satisfies PhoneVerificationBackendOverride;
