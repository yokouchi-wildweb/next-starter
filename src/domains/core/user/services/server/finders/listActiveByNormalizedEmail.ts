// src/domains/core/user/services/server/finders/listActiveByNormalizedEmail.ts
// 正規化したメールアドレス(auth の normalizeEmail: 前後の空白を除き NFC で小文字、D91 (a))が同じ、論理削除されていない利用者の行を読む(server だけ)。
// 保存する形が正規化した値なので、そのまま比べる(部分一意 users_email_uq の索引が効く)。退会済み(withdrawn)の行も返す(論理削除ではない)。
// 呼び手 = auth のパスワードの再設定(services/server/reset: 論理削除の人へは送らない)。同じメールの行は普通 1 つなので上限で切る
// 一意が数える行の全部(論理削除の行も)を読むのは listByNormalizedEmail(重複・メールの変更の確かめ)

import { and, asc, isNull } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { normalizedEmailEquals } from "../helpers/emailMatch";

/** 同じメールの行を読む数の上限 */
const SAME_EMAIL_LIMIT = 20;

/** normalizedEmail は呼び手が正規化した値(ここでは正規化しない) */
export async function listActiveByNormalizedEmail(normalizedEmail: string, tx?: DbTransaction): Promise<User[]> {
  if (!normalizedEmail) return [];
  const rows = await (tx ?? db)
    .select()
    .from(UserTable)
    .where(and(normalizedEmailEquals(normalizedEmail), isNull(UserTable.deletedAt)))
    .orderBy(asc(UserTable.createdAt))
    .limit(SAME_EMAIL_LIMIT);
  return rows as User[];
}
