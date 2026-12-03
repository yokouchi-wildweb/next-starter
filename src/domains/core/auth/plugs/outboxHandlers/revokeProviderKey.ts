// src/domains/core/auth/plugs/outboxHandlers/revokeProviderKey.ts
// 送り箱の処理 auth.revokeProviderKey: 用途を外して、どの許可も指さなくなった提供元の鍵を提供元の側で取り消し、行を消す(D54 (5) D63)。
// 外す道(services/server/connections/removeUse.ts)が同じ取引で鍵に使えない印(unusable_at)を付けて積む。中身は鍵の行の id だけ(秘密を入れない)。
// - 提供元の項目は入口の道具 connectionProviders(@/wiring/authBackend の読み手。cron の outbox-dispatch の task.ts が渡す)から発行元で引く。
//   押す時は道具が無い = 保留(定期処理が届ける)
// - 行が無い・印が外れている(つなぎ直して新しい鍵を書いた)= 何もしない(何度届いても同じ)。項目に取り消しが無ければ消すだけ
// - 取り消しの後、印の付いたままの行だけ消し、許可も鍵も残らない身元の行も消す
// - 提供元の項目が見つからない(鍵・秘密の未設定)= 投げる(再試行、上限で隔離)

import { z } from "zod";

import { deleteRevokedKey, findKey } from "@/domains/core/auth/services/server/connections/store";
import { requireOutboxDep } from "@/domains/core/outbox/services/server";
import type { OutboxHandler } from "@/domains/core/outbox/points";
import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { decrypt } from "@/lib/crypto";
import { db } from "@/lib/drizzle";

export type RevokeProviderKeyPayload = { v: 1; keyId: string };

/** 入口の道具の名前(提供元の項目の読み手) */
export const CONNECTION_PROVIDERS_DEP = "connectionProviders";

export const handler: OutboxHandler<RevokeProviderKeyPayload> = {
  kind: "auth.revokeProviderKey",
  schema: z.object({ v: z.literal(1), keyId: z.string().min(1) }),
  async handle(payload, ctx) {
    const registry = requireOutboxDep<ConnectionProviderRegistry>(ctx.deps, CONNECTION_PROVIDERS_DEP);
    const key = await findKey(payload.keyId);
    if (!key || !key.unusableAt) return;
    const provider = registry.findByIssuer(key.issuer);
    if (!provider) throw new Error(`発行元 ${key.issuer} の提供元の項目が無い(鍵・秘密が未設定)。鍵を取り消せない`);
    if (provider.revoke) {
      await provider.revoke({
        slot: key.slot,
        accessToken: decrypt(key.accessTokenEncrypted),
        refreshToken: key.refreshTokenEncrypted ? decrypt(key.refreshTokenEncrypted) : null,
        expiresAt: key.expiresAt,
      });
    }
    await db.transaction((tx) => deleteRevokedKey(key.id, key.identityId, tx));
  },
};
