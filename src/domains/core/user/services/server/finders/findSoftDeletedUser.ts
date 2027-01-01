// src/domains/core/user/services/server/finders/findSoftDeletedUser.ts
// ソフトデリート済みの利用者をメールアドレス・ロールの区分・アカウントの種類で探す(管理画面の作成の再登録の前)。
// 種類は身元で決める(受け口 userProviderAccount、上流は auth の身元の表):
// local = 自前の身元を持つ / provider = 選んだ口の実装のアカウントを持つ / former = 以前の土台のアカウントを持つ。
// 呼び手は拾う種類を優先の順に渡す。当たった種類を行と一緒に返す(復元がそれでパスワードの書き方を決める)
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
  /** 拾う種類(優先の順。前の種類で見つかれば次は見ない) */
  accounts: readonly UserAccountKind[];
  /** 作る利用者のロール(同じ区分の行だけを探す) */
  role: string;
  email: string;
};

export type SoftDeletedUserMatch = { user: User; account: UserAccountKind };

/** 同じメールのソフトデリート済みの行で、ロールの区分が同じで、渡した種類のアカウントを持つ最初の 1 人(無ければ null) */
export async function findSoftDeletedUser({ accounts, role, email }: FindSoftDeletedUserParams): Promise<SoftDeletedUserMatch | null> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return null;

  const rows = await db
    .select(getPublicColumns(UserTable))
    .from(UserTable)
    .where(and(normalizedEmailEquals(normalizedEmail), isNotNull(UserTable.deletedAt)))
    .orderBy(UserTable.deletedAt)
    .limit(SAME_EMAIL_LIMIT);
  const sameCategory = rows.filter((row) => getRoleCategory(row.role) === getRoleCategory(role));
  for (const account of accounts) {
    for (const row of sameCategory) {
      if (await accountKindIs(row.id, account)) return { user: row as User, account };
    }
  }
  return null;
}

/** 同じメールの行を見る数の上限(同じメールの行は種類ごとに 1 つずつが普通) */
const SAME_EMAIL_LIMIT = 20;
