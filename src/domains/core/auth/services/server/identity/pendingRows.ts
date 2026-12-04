// src/domains/core/auth/services/server/identity/pendingRows.ts
//
// 切り替えの命令が確かめの後に消す仮の行(D91 (e): 事前登録の古い流れが残した users.status = pending の行。新しい流れは仮の行を作らない)。
// 引くのは 1 回きりの写しと同じ SQL の読み(users は user ドメインの表、02-10 まで)、消すのは user の書き手 userService.hardDelete
// (節目 hardDeleting・監査・FK の cascade)。締切まで 1 人ずつ。締切で止まれば incomplete(同じ命令で続きから)

import { sql } from "drizzle-orm";

import { userService } from "@/domains/core/user/services/server/userService";
import { db } from "@/lib/drizzle";

/** 消す理由(監査の行) */
export const PENDING_DELETE_REASON = "auth:switch: 切り替えで仮の行を消す(D91 (e))";

const PAGE_SIZE = 200;

export type PendingDeleteResult = { deleted: number; incomplete: boolean };

/** 仮の行の id(id の順、上限つき) */
export async function listPendingUserIds(limit = PAGE_SIZE): Promise<string[]> {
  const rows = (await db.execute(sql`select id from users where status = 'pending' order by id limit ${limit}`)) as unknown as Array<{ id: string }>;
  return rows.map((row) => row.id);
}

/** 仮の行を締切まで消す(依存を渡せる形: 単体テストは偽物) */
export async function deletePendingUsers(
  deadline: Date,
  deps: { list: () => Promise<string[]>; remove: (userId: string) => Promise<void>; now?: () => number } = {
    list: () => listPendingUserIds(),
    remove: (userId) => userService.hardDelete({ userId, reason: PENDING_DELETE_REASON }),
  },
): Promise<PendingDeleteResult> {
  const now = deps.now ?? (() => Date.now());
  let deleted = 0;
  for (;;) {
    const ids = await deps.list();
    if (ids.length === 0) return { deleted, incomplete: false };
    for (const userId of ids) {
      if (now() >= deadline.getTime()) return { deleted, incomplete: true };
      await deps.remove(userId);
      deleted += 1;
    }
  }
}
