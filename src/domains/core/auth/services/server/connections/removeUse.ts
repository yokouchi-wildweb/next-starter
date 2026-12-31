// src/domains/core/auth/services/server/connections/removeUse.ts
//
// 利用者の 1 つの提供元のつながりを解く = その身元の用途の許可を全部外す(auth.connectionFlows、D146 D54 (5) D60 D112)。
// 外すのはログイン中のセッションだけで足りる(本人確認のやり直しは無い)。
// ルート DELETE /api/me/connections/[provider](../account/connections.ts の removeMyConnection が呼ぶ)。呼び手は提供元の読み手を渡す(ドメインは wiring を読まない)。
// 1 つの取引(送り箱の withOutbox、閉じていれば積むと止める: ../outboxScope.ts)で(取引の中の本体 removeGrantInTx は退会の節目 ./withdraw.ts と共有):
//   - 自分の身元だけ(無い・他人の物は 404)
//   - 最後のログインの方法は外させない: この身元が login の許可を持ち、ほかにログインに使える身元が無ければ 409(自前のパスワードの身元は数え、以前の土台の身元は数えない: ./store.ts の loginIdentityIdsOfUser)
//   - 許可ごとに: 許可の行を消し、用途の項目の removed(理由つき。外への副作用は enqueueOutbox だけ)・監査 auth.connection.removed
//   - 情報の入れ物: 残る許可のどれも頼まない項目を消す(D60)
//   - 鍵: 残る許可のどれも指さない枠の鍵に使えない印を付け、送り箱 auth.revokeProviderKey で提供元の側で取り消してから消す(D54 (5) D63)
//   - 許可も鍵も残らない身元の行を消す(鍵の取り消しを待つ身元は、取り消しの処理が最後に消す)

import { randomUUID } from "node:crypto";

import { gate } from "@/featureGate";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import type { OutboxEnqueueInput } from "@/domains/core/outbox/services/server";
import type { DbTransaction } from "@/lib/crud/server";
import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

import { authConfig } from "../../../config";
import { runWithOutbox } from "../outboxScope";
import { connectionUses } from "../../../extensions/connectionUses";
import type { ConnectionUseItem, ConnectionUseRemovedReason } from "../../../types";
import type { RevokeProviderKeyPayload } from "../../../plugs/outboxHandlers/revokeProviderKey";
import {
  deleteGrant,
  deleteIdentityIfEmpty,
  deleteInfosExcept,
  findIdentityById,
  listGrantsOfIdentity,
  loginIdentityIdsOfUser,
  LOGIN_USE,
  markKeysUnusableExcept,
} from "./store";

export type RemoveConnectionInput = {
  userId: string;
  /** 身元の行の id(auth_identities.id) */
  identityId: string;
  reason: ConnectionUseRemovedReason;
  /** 提供元の項目の読み手(route・wiring の呼び手が @/wiring/authBackend から渡す) */
  providers: ConnectionProviderRegistry;
};

/** 最後のログインの方法を外そうとした */
export const LAST_LOGIN_MESSAGE = "最後のログインの方法は外せません。先にほかのログインの方法を足してください";

function findUseItem(name: string): ConnectionUseItem | null {
  return gate.plugs(connectionUses).find((entry) => entry.plug.name === name)?.plug ?? null;
}

/** 用途の頼む情報(設定 connections の info、無ければ用途の infoAsked) */
function infoOf(providerName: string | null, use: string, item: ConnectionUseItem | null): readonly string[] {
  const setting = providerName ? authConfig.connections[providerName]?.[use] : undefined;
  return setting?.info ?? item?.infoAsked ?? [];
}

/** 提供元のつながりを解く(身元の許可を全部外す) */
export async function removeConnection(input: RemoveConnectionInput): Promise<void> {
  const { userId, identityId, reason } = input;
  await runWithOutbox(async ({ tx, enqueue }) => {
    const identity = await findIdentityById(identityId, tx);
    const grants = identity && identity.user_id === userId ? await listGrantsOfIdentity(identityId, tx) : [];
    if (!identity || grants.length === 0) throw new DomainError("この接続は見つかりません", { status: 404 });
    if (grants.some((grant) => grant.use === LOGIN_USE)) {
      const others = (await loginIdentityIdsOfUser(userId, tx)).filter((id) => id !== identityId);
      if (others.length === 0) throw new DomainError(LAST_LOGIN_MESSAGE, { status: 409 });
    }

    const providerName = input.providers.findByIssuer(identity.issuer)?.name ?? null;
    for (const grant of grants) {
      await removeGrantInTx({ userId, identity, use: grant.use, reason, providerName }, tx, enqueue);
    }
  });
}

/** 取引の中で外す 1 つの許可(身元は本人の物と確かめ済み) */
export type GrantToRemove = {
  userId: string;
  identity: { id: string; issuer: string; subject: string };
  use: string;
  reason: ConnectionUseRemovedReason;
  /** 提供元の項目の名前(読み手を持たない呼び手 = 退会の節目は null: 用途の項目へは発行元を渡し、情報の項目は用途の infoAsked) */
  providerName: string | null;
};

/**
 * 呼び手の取引の中で許可を 1 つ外す(外す道と退会の節目が共有する本体): 許可の行を消し、用途の項目の removed・残る許可の理由で持つ情報と鍵の枠だけ残し、
 * 使えなくした鍵の取り消しを送り箱に積み、鍵が残らなければ空の身元を消し、監査 auth.connection.removed
 */
export async function removeGrantInTx(
  input: GrantToRemove,
  tx: DbTransaction,
  enqueue: (input: OutboxEnqueueInput) => Promise<unknown>,
): Promise<void> {
  const { userId, identity, use, reason, providerName } = input;
  const identityId = identity.id;
  await deleteGrant(identityId, use, tx);
  const item = findUseItem(use);
  if (item) await item.removed({ userId, provider: providerName ?? identity.issuer, issuer: identity.issuer, subject: identity.subject }, reason, tx);

  // 残る許可の理由で持つ物だけ残す
  const remaining = await listGrantsOfIdentity(identityId, tx);
  const keepInfo = new Set<string>();
  const keepSlots = new Set<string>();
  for (const grant of remaining) {
    const remainingItem = findUseItem(grant.use);
    for (const name of infoOf(providerName, grant.use, remainingItem)) keepInfo.add(name);
    if (remainingItem && remainingItem.keyStorage !== "none") for (const slot of remainingItem.keyStorage) keepSlots.add(slot);
  }
  await deleteInfosExcept(identityId, [...keepInfo], tx);
  const keyIds = await markKeysUnusableExcept(identityId, [...keepSlots], tx);
  for (const keyId of keyIds) {
    const payload: RevokeProviderKeyPayload = { v: 1, keyId };
    // 鍵の行はつなぎ直しで同じ id のまま使い直されるので、外すたびに新しい鍵
    await enqueue({ kind: "auth.revokeProviderKey", payload, idempotencyKey: `${keyId}:${randomUUID()}` });
  }
  if (keyIds.length === 0) await deleteIdentityIfEmpty(identityId, tx);

  await auditLogger.record({
    targetType: "user",
    targetId: userId,
    subjectUserId: userId,
    action: "auth.connection.removed",
    metadata: { issuer: identity.issuer, use, reason },
    tx,
  });
}
