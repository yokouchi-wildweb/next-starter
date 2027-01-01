// src/domains/core/user/services/server/phoneNumber/freeEndedPhoneNumbers.ts
// すでに退会・論理削除した人の行に残る電話番号と確認済みの印を消す(pnpm task user:free-ended-phone-numbers の中身)。
// これからの退会は recordStatusTransition が同じ TX で消すので、対象はその前の行だけ。出すのは件数だけ(番号と id は出さない)
// - 凍結(banned)のまま削除された行・凍結から退会済みになった行は消さない(番号が空くと、凍結された人が登録し直せる)
// - 退会の履歴が無い行は、凍結されていたか分からないので消さず、件数を分けて出す

import { and, asc, count, eq, gt, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";

import { UserStatusHistoryTable, UserTable } from "@/domains/core/user/entities/drizzle";
import { db } from "@/lib/drizzle";

const BATCH_SIZE = 500;

export type FreeEndedPhoneNumbersInput = {
  /** true = 数えるだけ(何も書かない) */
  dryRun: boolean;
  /** 退会の履歴が無い行も消す(凍結された人がいないと運用者が確かめた時だけ) */
  includeUnknown?: boolean;
  /** この利用者だけを見る(テスト用)。省略 = 全員 */
  userIds?: readonly string[];
};

export type FreeEndedPhoneNumbersResult = {
  dryRun: boolean;
  /** 消した行(試し走りは消す予定の行) */
  freed: number;
  /** 凍結された人の行(番号を残す) */
  keptBanned: number;
  /** 退会の履歴が無く、消さなかった行 */
  keptUnknown: number;
};

type Kind = "free" | "banned" | "unknown";

/** 終わった人の行の種類。退会済みの行は、最後に退会済みになった時の前の状態で決める */
const kindOfRow = sql`CASE
  WHEN ${UserTable.status} = 'banned' THEN 'banned'
  WHEN ${UserTable.status} <> 'withdrawn' THEN 'free'
  ELSE COALESCE((
    SELECT CASE WHEN ${UserStatusHistoryTable.fromStatus} = 'banned' THEN 'banned' ELSE 'free' END
    FROM ${UserStatusHistoryTable}
    WHERE ${UserStatusHistoryTable.userId} = ${UserTable.id} AND ${UserStatusHistoryTable.toStatus} = 'withdrawn'
    ORDER BY ${UserStatusHistoryTable.changedAt} DESC
    LIMIT 1
  ), 'unknown')
END`;

function rowsOf(kinds: readonly Kind[], userIds: readonly string[] | undefined): SQL | undefined {
  return and(
    or(isNotNull(UserTable.phoneNumber), isNotNull(UserTable.phoneVerifiedAt)),
    or(eq(UserTable.status, "withdrawn"), isNotNull(UserTable.deletedAt)),
    or(...kinds.map((kind) => sql`${kindOfRow} = ${kind}`)),
    userIds ? inArray(UserTable.id, [...userIds]) : undefined,
  );
}

async function countRows(where: SQL | undefined): Promise<number> {
  const [row] = await db.select({ total: count() }).from(UserTable).where(where);
  return row?.total ?? 0;
}

export async function freeEndedPhoneNumbers({ dryRun, includeUnknown = false, userIds }: FreeEndedPhoneNumbersInput): Promise<FreeEndedPhoneNumbersResult> {
  const target = rowsOf(includeUnknown ? ["free", "unknown"] : ["free"], userIds);
  const freed = dryRun ? await countRows(target) : await clearRows(target);
  const keptBanned = await countRows(rowsOf(["banned"], userIds));
  const keptUnknown = includeUnknown ? 0 : await countRows(rowsOf(["unknown"], userIds));
  return { dryRun, freed, keptBanned, keptUnknown };
}

/** id の順に少しずつ消す。読んだ後に戻ってきた人を消さないよう、書く時にも同じ条件を見る */
async function clearRows(target: SQL | undefined): Promise<number> {
  let freed = 0;
  let last: string | null = null;
  for (;;) {
    const rows: { id: string }[] = await db
      .select({ id: UserTable.id })
      .from(UserTable)
      .where(and(target, last ? gt(UserTable.id, last) : undefined))
      .orderBy(asc(UserTable.id))
      .limit(BATCH_SIZE);
    if (rows.length === 0) return freed;
    const ids = rows.map(({ id }) => id);
    const cleared = await db
      .update(UserTable)
      .set({ phoneNumber: null, phoneVerifiedAt: null })
      .where(and(inArray(UserTable.id, ids), target))
      .returning({ id: UserTable.id });
    freed += cleared.length;
    last = ids[ids.length - 1];
  }
}
