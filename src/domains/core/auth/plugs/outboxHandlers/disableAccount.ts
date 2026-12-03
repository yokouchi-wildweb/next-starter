// src/domains/core/auth/plugs/outboxHandlers/disableAccount.ts
// 送り箱の処理 auth.disableAccount: 提供元のアカウントの無効化を「この値にする」(D58 (2))。
// banned にした時 disabled true、banned から active に戻した時 false(security_locked は無効にしない: 再設定で解くため)。
// 在らないアカウントは成功(消えた後に届いても同じ)。未設定は投げたまま(送り箱が保留する)

import { z } from "zod";

import { getAuthOperations } from "@/domains/core/auth/services/server/authPort";
import type { OutboxHandler } from "@/domains/core/outbox/points";
import { AuthAccountNotFoundError } from "@/lib/authBackend/server";

export type DisableAccountPayload = { v: 1; accountId: string; disabled: boolean };

export const handler: OutboxHandler<DisableAccountPayload> = {
  kind: "auth.disableAccount",
  schema: z.object({ v: z.literal(1), accountId: z.string().min(1), disabled: z.boolean() }),
  async handle(payload) {
    try {
      await getAuthOperations().updateAccount(payload.accountId, { disabled: payload.disabled });
    } catch (error) {
      if (error instanceof AuthAccountNotFoundError) return;
      throw error;
    }
  },
};
