// src/domains/core/user/services/server/finders/listActiveByEmail.ts
// メールアドレスが同じ、論理削除されていない利用者の行を全部読む(秘匿カラムつき、server だけ)。
// どれが自前のアカウント(自前の身元を持つ)かは auth が身元の表で選ぶ(credentialStore の自前のログイン・メールで引く口)。
// 1 メール 1 アカウント(D73)なので行は高々 1 つ(上限は念のため)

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
