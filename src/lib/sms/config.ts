// src/lib/sms/config.ts
//
// SMS の送信の設定(既定 + 上書き)。上書きは src/config/lib/sms.config.ts(@lib-config/sms)の 1 ファイル。
// 置き方: src/lib/README.md「設定の届け方」。合成: @/lib/defineConfig
// 値は呼んだ時に読む関数で受け、送る時と isConfigured の中でだけ呼ぶ(読み込み時には読まない)。空・undefined = 未設定

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/sms";

export type TwilioSmsConfig = {
  /** アカウントの SID(AC…)。URL に入る */
  accountSid: () => string | undefined;
  /** API キーの SID(SK…) */
  apiKeySid: () => string | undefined;
  /** API キーの秘密 */
  apiKeySecret: () => string | undefined;
  /** 送信元。Twilio の番号(E.164)か英数字の名前 */
  sender: () => string | undefined;
};

export type SmsConfig = { twilio: TwilioSmsConfig };

const defaults: SmsConfig = {
  twilio: {
    accountSid: () => undefined,
    apiKeySid: () => undefined,
    apiKeySecret: () => undefined,
    sender: () => undefined,
  },
};

export const smsConfigDef = defineConfig(defaults, { label: "sms" });

/** 上書きのファイルの型(`export default { ... } satisfies SmsOverride`) */
export type SmsOverride<E extends object = Record<never, never>> = OverrideOf<typeof smsConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る。鍵の関数はここでは呼ばない) */
export const smsConfig: SmsConfig = smsConfigDef.compose(override);
