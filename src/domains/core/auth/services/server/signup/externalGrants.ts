// src/domains/core/auth/services/server/signup/externalGrants.ts
//
// 本登録の送信(./submit.ts)の、外部の提供元の身元の後始末(1 つの節目の取引の中)。つながりは提供元ごとに 1 つ(D146): 登録の認証で頼んだ用途を全部付ける(D149)。

import { auditLogger } from "@/domains/core/auditLog/services/server";
import type { ConnectionProvider } from "@/lib/authBackend/points";
import type { DbTransaction } from "@/lib/crud/server";

import { connectionCatalogOf } from "../connections/catalogOf";
import {
  countUseGrantsOfUser,
  findIdentity,
  LOGIN_USE,
  setGrantProviderState,
  touchAuthenticated,
  unsealConnectionKeys,
  upsertGrant,
  writeInfos,
  writeKeys,
} from "../connections/store";
import type { RegistrationTicket } from "../registrationTicket";

/**
 * 外部の身元: 登録の認証で頼んだ用途(券の uses、古い券は login だけ)のうち今も開いている物を全部付ける(D149: つながりは提供元ごとに 1 つ、D146)。
 * 同じ取引で、用途ごとの許可(範囲 = 提供元が許した範囲。login は createWithIdentity が結んだ物)・最後の認証の時刻・情報の入れ物(届いた項目のうち
 * どれかの用途が頼む物 D60)・鍵(券が暗号にしたまま運んだ物、鍵の枠を持つ用途だけ)・新しい許可の granted(login は新しく結んだ身元の時だけ)。
 * 1 人の上限(perPersonLimit)に達した用途は付けずに記録する(戻る利用者が別の身元で持つ時)
 */
export async function recordExternalLogin(
  ticket: Pick<RegistrationTicket, "identity">,
  external: { issuer: string; subject: string },
  newlyLinked: boolean,
  userId: string,
  providers: readonly ConnectionProvider[],
  tx: DbTransaction,
): Promise<void> {
  const identity = await findIdentity(external, tx);
  if (!identity) throw new Error("submitSignup: 結んだ身元の行が無い");
  const provider = providers.find((item) => item.issuer === external.issuer);
  if (!provider) return;
  const catalog = connectionCatalogOf(providers);
  const asked = ticket.identity?.uses ?? [LOGIN_USE];
  const pairs = asked.map((use) => catalog.find(provider.name, use)).filter((pair) => pair !== null);
  const received = ticket.identity?.received ?? {};
  const info = new Set<string>();
  const slots = new Set<string>();
  for (const pair of pairs) {
    let created = false;
    if (pair.use === LOGIN_USE) {
      created = newlyLinked;
    } else {
      const limit = pair.useItem.perPersonLimit;
      if (limit !== undefined && (await countUseGrantsOfUser(userId, pair.use, tx)) >= limit) {
        console.warn(`[signup] ${provider.name}: use ${pair.use} not granted (per-person limit ${limit})`);
        continue;
      }
      created = (await upsertGrant({ identityId: identity.id, use: pair.use, scope: ticket.identity?.grantedScopes ?? null }, tx)).created;
    }
    await touchAuthenticated(identity.id, pair.use, tx);
    for (const name of pair.info) info.add(name);
    if (pair.useItem.keyStorage !== "none") for (const slot of pair.useItem.keyStorage) slots.add(slot);
    if (!created) continue;
    await pair.useItem.granted(
      {
        userId,
        provider: provider.name,
        issuer: external.issuer,
        subject: external.subject,
        received,
        setProviderState: async (state) => {
          await setGrantProviderState(identity.id, pair.use, state, tx);
        },
      },
      tx,
    );
    if (pair.use !== LOGIN_USE) {
      await auditLogger.record({
        targetType: "user",
        targetId: userId,
        subjectUserId: userId,
        action: "auth.connection.granted",
        metadata: { provider: provider.name, use: pair.use },
        tx,
      });
    }
  }
  await writeInfos(identity.id, received, [...info], tx);
  if (slots.size > 0) await writeKeys(identity.id, unsealConnectionKeys(ticket.identity?.keys), [...slots], tx);
}
