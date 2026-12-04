// src/domains/core/auth/services/server/connections/reads.ts
//
// つながりの公開の読み口(auth.connectionReads、D55 D54 (4) D60)。使うドメインは写しを作らず、ここから一括で読む。
// 提供元は項目そのもの(issuer、readKey は refresh も)で渡す: ドメインは wiring の読み手を読まないので、自分の lib の項目を import して渡す
// (messaging → lib line の provider、X の利用 → lib x の provider、Architect J83 Q3)。依存は createConnectionReads に渡す(単体テストは偽物、本物は下)。
// - listNotifyRecipients: 利用者の束のうち、その提供元の通知の許可(用途 notify)が生きている身元の subject と提供元の状態(LINE の友だちの状態など)
// - readInfos: 利用者の束 × 提供元の情報の入れ物(届いた項目だけ、D60)
// - readKey: 利用者 × 提供元 × 用途の鍵(用途の keyStorage の枠)。許可・鍵が無い・使えない印 = null。期限切れ(60 秒の余裕)で項目が refresh を持てば、
//   行を押さえた取引で読み直して(ほかが取り直していればそれを使う)取り直し、暗号にして書き戻す。save = 呼び手が取り直した鍵を書き戻す

import { gate } from "@/featureGate";
import type { ConnectionKey, ConnectionProvider } from "@/lib/authBackend/points";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { connectionUses } from "../../../extensions/connectionUses";
import type { ConnectionUseItem } from "../../../types";
import { findGrant, findIdentityOfUser, findUsableKey, listGrantHolders, listInfosOfUsers, updateKeyTokens } from "./store";

/** 通知の用途の名前(上流の項目は messaging の connectionUses/notify) */
export const NOTIFY_USE = "notify";

/** 期限の前にこの秒を残して取り直す */
export const KEY_EXPIRY_MARGIN_SECONDS = 60;

/** 一度に引く利用者の数 */
const USER_CHUNK = 500;

export type NotifyRecipient = { userId: string; subject: string; providerState: Record<string, unknown> | null };

export type UsableKey = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  /** 呼び手が取り直した鍵を書き戻す(暗号にして。外された鍵は書かない = false) */
  save(newKey: { accessToken: string; refreshToken?: string | null; expiresAt: Date | null }): Promise<boolean>;
};

type ProviderRef = Pick<ConnectionProvider, "issuer">;

export type ConnectionReadsDeps = {
  listGrantHolders: typeof listGrantHolders;
  listInfosOfUsers: typeof listInfosOfUsers;
  findIdentityOfUser: (userId: string, issuer: string) => Promise<{ id: string } | null>;
  hasGrant: (identityId: string, use: string) => Promise<boolean>;
  findUsableKey: typeof findUsableKey;
  updateKeyTokens: typeof updateKeyTokens;
  findUseItem: (use: string) => ConnectionUseItem | null;
  transaction: <T>(fn: (tx: DbTransaction) => Promise<T>) => Promise<T>;
  now?: () => Date;
};

function chunks<T>(values: readonly T[]): T[][] {
  const unique = [...new Set(values)];
  const result: T[][] = [];
  for (let i = 0; i < unique.length; i += USER_CHUNK) result.push(unique.slice(i, i + USER_CHUNK));
  return result;
}

export function createConnectionReads(deps: ConnectionReadsDeps) {
  const now = deps.now ?? (() => new Date());

  /** 通知の許可が生きている身元(利用者の束 × 提供元) */
  async function listNotifyRecipients(userIds: readonly string[], provider: ProviderRef): Promise<NotifyRecipient[]> {
    const result: NotifyRecipient[] = [];
    for (const chunk of chunks(userIds)) result.push(...(await deps.listGrantHolders(chunk, provider.issuer, NOTIFY_USE)));
    return result;
  }

  /** 情報の入れ物(利用者 → 項目 → 値)。届いていない利用者は鍵に無い */
  async function readInfos(userIds: readonly string[], provider: ProviderRef): Promise<Map<string, Record<string, unknown>>> {
    const result = new Map<string, Record<string, unknown>>();
    for (const chunk of chunks(userIds)) {
      for (const row of await deps.listInfosOfUsers(chunk, provider.issuer)) {
        const infos = result.get(row.userId) ?? {};
        infos[row.item] = row.value;
        result.set(row.userId, infos);
      }
    }
    return result;
  }

  function expired(key: ConnectionKey): boolean {
    return key.expiresAt !== null && key.expiresAt.getTime() - KEY_EXPIRY_MARGIN_SECONDS * 1000 <= now().getTime();
  }

  function usable(keyId: string, key: ConnectionKey): UsableKey {
    return {
      accessToken: key.accessToken,
      refreshToken: key.refreshToken,
      expiresAt: key.expiresAt,
      save: (newKey) =>
        deps.updateKeyTokens(keyId, { accessToken: newKey.accessToken, refreshToken: newKey.refreshToken ?? key.refreshToken, expiresAt: newKey.expiresAt }),
    };
  }

  /** 用途の鍵(期限切れは項目の refresh で取り直して書き戻す) */
  async function readKey(input: {
    userId: string;
    provider: Pick<ConnectionProvider, "issuer" | "refresh">;
    use: string;
  }): Promise<UsableKey | null> {
    const item = deps.findUseItem(input.use);
    const slot = item && item.keyStorage !== "none" ? item.keyStorage[0] : undefined;
    if (!slot) return null;
    const identity = await deps.findIdentityOfUser(input.userId, input.provider.issuer);
    if (!identity || !(await deps.hasGrant(identity.id, input.use))) return null;

    const found = await deps.findUsableKey(identity.id, slot);
    if (!found) return null;
    const refresh = input.provider.refresh?.bind(input.provider);
    if (!expired(found.key) || !refresh) return usable(found.id, found.key);

    // 押さえて読み直す: ほかの要求が先に取り直していれば、その鍵を使う(1 回きりのリフレッシュトークンを 2 度使わない)
    return deps.transaction(async (tx) => {
      const locked = await deps.findUsableKey(identity.id, slot, { tx, lock: true });
      if (!locked) return null;
      if (!expired(locked.key)) return usable(locked.id, locked.key);
      const next = await refresh(locked.key);
      await deps.updateKeyTokens(locked.id, next, tx);
      return usable(locked.id, { ...next, slot });
    });
  }

  return { listNotifyRecipients, readInfos, readKey };
}

/** 本物の束 */
export const { listNotifyRecipients, readInfos, readKey } = createConnectionReads({
  listGrantHolders,
  listInfosOfUsers,
  findIdentityOfUser: (userId, issuer) => findIdentityOfUser(userId, issuer),
  hasGrant: async (identityId, use) => (await findGrant(identityId, use)) !== null,
  findUsableKey,
  updateKeyTokens,
  findUseItem: (use) => gate.plugs(connectionUses).find((entry) => entry.plug.name === use)?.plug ?? null,
  transaction: (fn) => db.transaction((tx) => fn(tx as DbTransaction)),
});
