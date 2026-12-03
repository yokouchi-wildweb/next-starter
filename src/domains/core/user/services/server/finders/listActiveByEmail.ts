// src/domains/core/user/services/server/finders/listActiveByEmail.ts
// メールアドレスが同じ、論理削除されていない利用者の行を全部読む(秘匿カラムつき、server だけ)。
// どれが自前のアカウント(自前の身元を持つ)かは auth が身元の表で選ぶ(credentialStore の自前のログイン・メールで引く口)。
// users の古い列 provider_type は読まない(D29)。同じメールの行は種類ごとに 1 つずつが普通なので上限で切る

import { and, asc, isNull } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { normalizeEmail } from "@/utils/normalizeEmail";

import { normalizedEmailEquals } from "../helpers/emailMatch";

/** 同じメールの行を読む数の上限 */
const SAME_EMAIL_LIMIT = 20;

export async function listActiveByEmail(email: string, tx?: DbTransaction): Promise<User[]> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return [];
  const rows = await (tx ?? db)
    .select()
    .from(UserTable)
    .where(and(normalizedEmailEquals(normalizedEmail), isNull(UserTable.deletedAt)))
    .orderBy(asc(UserTable.createdAt))
    .limit(SAME_EMAIL_LIMIT);
  return rows as User[];
}
