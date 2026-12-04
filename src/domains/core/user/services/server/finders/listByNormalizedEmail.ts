// src/domains/core/user/services/server/finders/listByNormalizedEmail.ts
// 正規化したメールアドレス(@/utils/normalizeEmail)を持つ利用者の行を、論理削除の行も含めて読む(server だけ)。
// 1 メール 1 アカウント = 部分一意 users_email_uq が数える行の全部(D73: 退会・論理削除の行も)と同じ集まり。
// 呼び手 = auth の重複の確かめ(services/server/duplicates)とメールの変更の確かめ(services/server/account)。
// 管理者が論理削除した人のアドレスも「使われている」と答えるため(読み飛ばすと送信の時に一意にぶつかる)。
// 論理削除の行を飛ばして読むのは listActiveByNormalizedEmail(パスワードの再設定)

import { asc } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { normalizedEmailEquals } from "../helpers/emailMatch";

/** 同じメールの行を読む数の上限(一意なので普通 1 つ) */
const SAME_EMAIL_LIMIT = 20;

/** normalizedEmail は呼び手が正規化した値(ここでは正規化しない)。行の deletedAt で論理削除を見分ける */
export async function listByNormalizedEmail(normalizedEmail: string, tx?: DbTransaction): Promise<User[]> {
  if (!normalizedEmail) return [];
  const rows = await (tx ?? db)
    .select()
    .from(UserTable)
    .where(normalizedEmailEquals(normalizedEmail))
    .orderBy(asc(UserTable.createdAt))
    .limit(SAME_EMAIL_LIMIT);
  return rows as User[];
}
