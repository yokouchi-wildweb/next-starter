// src/domains/core/phoneVerification/config.ts
// 電話番号の確認でコードを送る前の守りの値(既定 + 上書き)。上書きは src/config/domains/phoneVerification.config.ts
// (このファイルだけが読む)。置き方: src/config/README.md。合成: @/lib/defineConfig。読み手は services/server/sendGuards.ts
// 使うかどうかは門番の規則 src/featureGate/rules/phoneVerification.ts の入切だけで決める(この設定に入切の鍵は無い)

import { z } from "zod";

import override from "@/config/domains/phoneVerification.config";
import { defineConfig, type OverrideOf } from "@/lib/defineConfig";

/** windowSeconds 秒の間に max 回まで送れる */
export type PhoneSendLimit = { max: number; windowSeconds: number };

export type PhoneVerificationConfig = {
  /**
   * 送ってよい宛先の国番号(+ を付けない数字)。上書きは丸ごと置き換わるので、日本も残すなら "81" も書く。
   * 1 つの国番号が複数の国を含むことがある("1" = 米国・カナダ・カリブ海の国々)。続く番号まで書けば狭められる(例 "1808" = ハワイ州)
   */
  allowedCallingCodes: string[];
  /** 同じ番号へもう一度送れるまでの秒数 */
  resendIntervalSeconds: number;
  limits: {
    /** 同じ番号へ(送る人が違っても合わせて数える) */
    perNumber: PhoneSendLimit;
    /** 1 人の利用者が(番号が違っても合わせて数える) */
    perUser: PhoneSendLimit;
    /** 同じ IP から。携帯の回線は大勢で 1 つの IP を共有するので、小さくしすぎない。IP が分からない時は数えない */
    perIp: PhoneSendLimit;
  };
};

const DAY_SECONDS = 86_400;

const defaults: PhoneVerificationConfig = {
  allowedCallingCodes: ["81"],
  resendIntervalSeconds: 60,
  limits: {
    perNumber: { max: 5, windowSeconds: DAY_SECONDS },
    perUser: { max: 10, windowSeconds: DAY_SECONDS },
    perIp: { max: 100, windowSeconds: 3_600 },
  },
};

const positiveInteger = z.number().int().min(1);
const limitSchema = z.object({ max: positiveInteger, windowSeconds: positiveInteger }).passthrough();

/** 合成した値の検査(読み込み時)。誤った値で守りが黙って外れないように止める */
const schema = z
  .object({
    allowedCallingCodes: z
      .array(z.string().regex(/^[1-9]\d{0,6}$/, { message: '国番号は + を付けない数字で書く(例 "81")' }))
      .min(1, { message: "送ってよい国番号を 1 つ以上書く" }),
    resendIntervalSeconds: positiveInteger,
    limits: z.object({ perNumber: limitSchema, perUser: limitSchema, perIp: limitSchema }).passthrough(),
  })
  .passthrough();

export const phoneVerificationConfigDef = defineConfig(defaults, { label: "phoneVerification", schema });

/** 上書きのファイルの型(`export default { ... } satisfies PhoneVerificationOverride`) */
export type PhoneVerificationOverride<E extends object = Record<never, never>> = OverrideOf<typeof phoneVerificationConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る) */
export const phoneVerificationConfig: PhoneVerificationConfig = phoneVerificationConfigDef.compose(override);
