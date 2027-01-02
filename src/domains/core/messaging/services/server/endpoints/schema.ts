// src/domains/core/messaging/services/server/endpoints/schema.ts
//
// 端末の帳簿の登録の入力(どの送信チャンネルも同じ形。送信チャンネルごとの形は後の指令)と、本人へ返す安全な DTO。

import { z } from "zod";

/** metadata の JSON の大きさの上限(バイト) */
const METADATA_MAX_BYTES = 2048;
/** 購読の鍵の数の上限 */
const KEYS_MAX_COUNT = 8;

/** 登録の入力(宛先は送信チャンネルの中の宛先: プッシュのトークン・電話番号など。秘密は metadata に入れない) */
export const RegisterMessageEndpointInputSchema = z
  .object({
    channel: z.string().trim().min(1).max(64),
    address: z.string().trim().min(1).max(2048),
    /** 宛先の種類(web / ios / android など、送信チャンネルが決める。種類ごとの宣言 endpoint.kinds があれば必須) */
    kind: z.string().trim().min(1).max(32).optional(),
    /** 付加情報(平らな値だけ。秘密は入れない) */
    metadata: z
      .record(z.string().max(64), z.union([z.string().max(256), z.number(), z.boolean(), z.null()]))
      .optional()
      .refine((value) => !value || JSON.stringify(value).length <= METADATA_MAX_BYTES, {
        message: `metadata は ${METADATA_MAX_BYTES} バイトまで`,
      }),
    /** 購読の鍵(送信チャンネルが宛先の形に keys を宣言した時だけ。例 Web Push の p256dh と auth) */
    keys: z
      .record(z.string().max(64), z.string().min(1).max(512))
      .optional()
      .refine((value) => !value || Object.keys(value).length <= KEYS_MAX_COUNT, { message: `keys は ${KEYS_MAX_COUNT} 個まで` }),
  })
  .strict();

export type RegisterMessageEndpointInput = z.infer<typeof RegisterMessageEndpointInputSchema>;

/** 本人へ返す端末の帳簿の行(宛先は末尾 6 文字だけ、metadata と購読の鍵は返さない) */
export type MessageEndpointDto = {
  id: string;
  channel: string;
  kind: string | null;
  /** 宛先の末尾 6 文字(トークンは持ち主の証になりうるので全体は返さない) */
  addressHint: string;
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
};
