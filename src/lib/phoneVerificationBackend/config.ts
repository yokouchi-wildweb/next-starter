// src/lib/phoneVerificationBackend/config.ts
//
// サーバーから送る文の設定(既定 + 上書き)。上書きは src/config/lib/phoneVerificationBackend.config.ts(@lib-config/phoneVerificationBackend)。
// 上流の上書きは事業の素性(@/business)の短いサービス名を写す。lib は @/business を直に読まない(閉じた lib の決まり)

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/phoneVerificationBackend";

export type PhoneVerificationBackendConfig = {
  /** コードを送る文の頭に出すサービスの名前。空なら出さない。長い名前は文に収まる長さに縮む */
  serviceName: string;
};

const defaults: PhoneVerificationBackendConfig = { serviceName: "" };

export const phoneVerificationBackendConfigDef = defineConfig(defaults, { label: "phoneVerificationBackend" });

/** 上書きのファイルの型(`export default { ... } satisfies PhoneVerificationBackendOverride`) */
export type PhoneVerificationBackendOverride<E extends object = Record<never, never>> = OverrideOf<typeof phoneVerificationBackendConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る) */
export const phoneVerificationBackendConfig: PhoneVerificationBackendConfig = phoneVerificationBackendConfigDef.compose(override);
