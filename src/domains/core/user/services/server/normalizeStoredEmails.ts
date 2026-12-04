// src/domains/core/user/services/server/normalizeStoredEmails.ts
//
// 保存済みの users.email を normalizeEmail の形に書き直す(D93「小文字にそろえた後に部分一意」、D121)。
// 呼び手は auth の切り替えの命令 auth:switch だけ: 確かめ(正規化したメールの重なり emailCollisions 0)が通った後・成功の記録の前に 1 回。
// - 形の違う行だけを 1 人 1 つの節目の TX で書く(行の更新 + 節目 attributesChanged(email)。満たした表の写しも追う)
// - 提供元のログインの名前は書かない(Firebase のメールは提供元の側で小文字。ここは users の行の形だけ)
// - 1 メール 1 アカウントのぶつかりは 409(withEmailUnique)。確かめが 0 を見た後なので起きない前提、起きたら止まる
// - 打ち直せる: 2 回目は書き直す行が無い

import { and, asc, eq, gt, isNotNull } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import { db } from "@/lib/drizzle";
import { normalizeEmail } from "@/utils/normalizeEmail";

import { withEmailUnique } from "./helpers/emailMatch";
import { lifecycleBaseOf, runUserLifecycle, withUserLifecycleTransaction } from "./lifecycle";
import { userBase } from "./userBase";

/** 1 回に読む行の数 */
const PAGE_SIZE = 500;

export type NormalizeStoredEmailsResult = {
  /** 読んだメールの在る行 */
  scanned: number;
  /** 書き直した行 */
  normalized: number;
};

/** メールの在る行を id の順に読み、形の違う行を normalizeEmail の形に書き直す */
export async function normalizeStoredEmails(): Promise<NormalizeStoredEmailsResult> {
  const result: NormalizeStoredEmailsResult = { scanned: 0, normalized: 0 };
  let afterId: string | null = null;
  for (;;) {
    const rows: Array<{ id: string; email: string | null }> = await db
      .select({ id: UserTable.id, email: UserTable.email })
      .from(UserTable)
      .where(and(isNotNull(UserTable.email), afterId ? gt(UserTable.id, afterId) : undefined))
      .orderBy(asc(UserTable.id))
      .limit(PAGE_SIZE);
    if (rows.length === 0) break;
    result.scanned += rows.length;
    for (const row of rows) {
      if (row.email === null) continue;
      const normalized = normalizeEmail(row.email);
      if (normalized === row.email) continue;
      await withUserLifecycleTransaction(undefined, async (tx) => {
        const [updated] = await withEmailUnique(() =>
          tx.update(UserTable).set({ email: normalized, updatedAt: new Date() }).where(eq(UserTable.id, row.id)).returning({ id: UserTable.id, isDemo: UserTable.isDemo }),
        );
        if (updated) await runUserLifecycle("attributesChanged", { ...lifecycleBaseOf(updated), changed: ["email"] }, tx);
      });
      result.normalized += 1;
    }
    afterId = rows[rows.length - 1].id;
  }
  if (result.normalized > 0) userBase.invalidateRequestMemo();
  return result;
}
