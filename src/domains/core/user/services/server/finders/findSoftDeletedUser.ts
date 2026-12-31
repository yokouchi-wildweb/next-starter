// src/domains/core/user/services/server/finders/findSoftDeletedUser.ts
// ソフトデリート済みの利用者をメールアドレス・ロールの区分・アカウントの種類で探す(管理画面の作成の再登録の前)。
// 種類は身元で決める(受け口 userProviderAccount、上流は auth の身元の表):
// local = 自前の身元を持つ / provider = 選んだ口の実装のアカウントを持つ。
// 口 auth が local なら一般の利用者も自前の身元を持つので、種類だけでは管理者と見分けられない: 作るロールと同じ区分の行だけを返す
// (管理者の作成が一般の人の行を管理者として戻さない、逆も)

import { and, isNotNull } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { getRoleCategory } from "@/domains/core/user/constants";
import { getPublicColumns } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { normalizeEmail } from "@/utils/normalizeEmail";

import { accountKindIs, type UserAccountKind } from "../helpers/accountKind";
import { normalizedEmailEquals } from "../helpers/emailMatch";

export type FindSoftDeletedUserParams = {
  account: UserAccountKind;
  /** 作る利用者のロール(同じ区分の行だけを探す) */
  role: string;
  email: string;
};

/** 同じメールのソフトデリート済みの行で、ロールの区分が同じで、その種類のアカウントを持つ最初の 1 人(無ければ null) */
export async function findSoftDeletedUser({ account, role, email }: FindSoftDeletedUserParams): Promise<User | null> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return null;

  const rows = await db
    .select(getPublicColumns(UserTable))
    .from(UserTable)
    .where(and(normalizedEmailEquals(normalizedEmail), isNotNull(UserTable.deletedAt)))
    .orderBy(UserTable.deletedAt)
    .limit(SAME_EMAIL_LIMIT);
  for (const row of rows) {
    if (getRoleCategory(row.role) !== getRoleCategory(role)) continue;
    if (await accountKindIs(row.id, account)) return row as User;
  }
  return null;
}

/** 同じメールの行を見る数の上限(同じメールの行は種類ごとに 1 つずつが普通) */
const SAME_EMAIL_LIMIT = 20;
