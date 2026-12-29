// src/domains/core/user/services/server/finders/grantBlockOf.ts
//
// 他人の行いで付く物(紹介の報酬・クーポンの発行者への報酬など)を、その受け取り手に付けてよいかの公開の読み。呼び手の TX を受ける。
// 付けない受け取り手 = 行が無い・論理削除済み・退会済み(withdrawn)・永久追放(banned)、アカウントが終わった人(D390)。
// 処分保留・セキュリティロック・休会・仮登録は一時の状態なので付ける(得た報酬を失わせない。付け直しの仕組みは無い)。
// どの状態を外すかの決まりはここだけに置く(読み手は理由を報酬の行に残し、付けない)

import { eq } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { UserStatus } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

/** 付けない理由(null = 付けてよい) */
export type GrantBlock = "missing" | "deleted" | "withdrawn" | "banned";

/** アカウントが終わった状態(付けない) */
const ENDED_STATUSES: readonly UserStatus[] = ["withdrawn", "banned"];

/** 行の状態から付けない理由を決める(純関数) */
export function grantBlockOfRow(row: { status: UserStatus; deletedAt: Date | null } | null): GrantBlock | null {
  if (!row) return "missing";
  if (row.deletedAt) return "deleted";
  if (ENDED_STATUSES.includes(row.status)) return row.status as GrantBlock;
  return null;
}

/** id の利用者に他人の行いで付く物を付けてよいか(付けない理由、null = 付けてよい) */
export async function grantBlockOf(userId: string, tx?: DbTransaction): Promise<GrantBlock | null> {
  const [row] = await (tx ?? db)
    .select({ status: UserTable.status, deletedAt: UserTable.deletedAt })
    .from(UserTable)
    .where(eq(UserTable.id, userId))
    .limit(1);
  return grantBlockOfRow((row as { status: UserStatus; deletedAt: Date | null } | undefined) ?? null);
}
