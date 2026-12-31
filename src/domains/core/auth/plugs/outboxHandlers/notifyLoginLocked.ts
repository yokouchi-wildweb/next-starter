// src/domains/core/auth/plugs/outboxHandlers/notifyLoginLocked.ts
// 送り箱の処理 auth.notifyLoginLocked: 一般の利用者に、最初の一時のロックをメールで知らせる(中身は services/server/lockout/notice.ts)。
// 送信の冪等の鍵 = 送り箱の行の id なので、何度届いても 1 通

import { z } from "zod";

import { sendLoginLockedNotice } from "@/domains/core/auth/services/server/lockout/notice";
import type { OutboxHandler } from "@/domains/core/outbox/points";

export type NotifyLoginLockedPayload = {
  v: 1;
  userId: string;
  /** ロックした時刻と終わり(ISO)。届ける時には資格の行がもう変わっていることがあるので、ここに持つ */
  lockedAt: string;
  lockedUntil: string;
};

export const handler: OutboxHandler<NotifyLoginLockedPayload> = {
  kind: "auth.notifyLoginLocked",
  schema: z.object({
    v: z.literal(1),
    userId: z.string().min(1),
    lockedAt: z.string().datetime(),
    lockedUntil: z.string().datetime(),
  }),
  async handle(payload, ctx) {
    await sendLoginLockedNotice(payload, ctx.id);
  },
};
