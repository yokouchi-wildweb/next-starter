// src/domains/core/user/services/server/finders/listActiveByNormalizedEmail.ts
// 正規化したメールアドレス(auth の normalizeEmail: 前後の空白を除き NFC で小文字、D91 (a))が同じ、論理削除されていない利用者の行を読む(server だけ)。
// 保存済みの users.email はまだ大文字小文字が混じる(02-10 で小文字にそろえる)ので、DB の側も lower(normalize(btrim(email), NFC)) にして比べる。
// 索引は無い(02-10 の小文字そろえと部分 unique の後に普通の比べに戻す)。退会済み(withdrawn)の行も返す(論理削除ではない)。
// 呼び手 = auth の重複の確かめ(services/server/duplicates)。同じメールの行は普通 1 つなので上限で切る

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
