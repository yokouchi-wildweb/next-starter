// src/domains/core/auth/services/server/connections/withdraw.ts
//
// 退会の時のつながりの後片付け(D63 (7)、受け口 userLifecycle の auth の項目 plugs/userLifecycle/connections.ts が節目 cleanup の取引で呼ぶ)。
// - login 以外の用途の許可(通知・API の利用など)は外す: 外す道と同じ本体(./removeUse.ts の removeGrantInTx、理由 withdrawn)。
//   用途の項目の removed・残る許可の理由で持つ情報と鍵の枠だけ残す・使えなくした鍵は送り箱 auth.revokeProviderKey で取り消してから消す・監査
// - login の許可を持たない身元は許可と一緒に行も消す(鍵の取り消しを待つ身元は取り消しの処理が最後に消す)
// - login の許可(ログインの方法)は残す: 戻った退会者が同じ方法でログインして本登録フォームへ進む(D63 (3))
// 提供元の項目の読み手は節目の取引に無い(ドメインは wiring を読まない): 用途の項目へは発行元を渡し、残す情報は用途の infoAsked(Architect J83 Q1)

import type { OutboxEnqueueInput } from "@/domains/core/outbox/services/server";
import type { DbTransaction } from "@/lib/crud/server";

import { removeGrantInTx } from "./removeUse";
import { deleteIdentityIfEmpty, listGrantsOfUser, listIdentitiesOfUser, LOGIN_USE } from "./store";

/** 退会した利用者の login 以外の許可を外し、空になった身元を消す。外した許可の数を返す */
export async function withdrawConnections(
  userId: string,
  tx: DbTransaction,
  enqueue: (input: OutboxEnqueueInput) => Promise<unknown>,
): Promise<number> {
  const identities = await listIdentitiesOfUser(userId, tx);
  const grants = await listGrantsOfUser(userId, tx);
  let removed = 0;
  for (const grant of grants) {
    if (grant.use === LOGIN_USE) continue;
    const identity = identities.find((row) => row.id === grant.identity_id);
    if (!identity) continue;
    await removeGrantInTx({ userId, identity, use: grant.use, reason: "withdrawn", providerName: null }, tx, enqueue);
    removed += 1;
  }
  // 許可を持たなかった身元(用途を外し切った後に残った行)も、鍵が無ければ消す
  for (const identity of identities) await deleteIdentityIfEmpty(identity.id, tx);
  return removed;
}
