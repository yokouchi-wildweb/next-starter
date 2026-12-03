// src/domains/core/user/services/server/helpers/assertEmailAvailability.ts
// 同じメールで同じ種類のアカウントを持つ利用者が居ないことを確かめる(管理画面の作成)。種類は身元で決める(./accountKind.ts、古い列は読まない)

import { UserTable } from "@/domains/core/user/entities/drizzle";
import { db } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";
import { normalizeEmail } from "@/utils/normalizeEmail";

import { accountKindIs, type UserAccountKind } from "./accountKind";
import { normalizedEmailEquals } from "./emailMatch";

export type AssertEmailAvailabilityParams = {
  account: UserAccountKind;
  email: string;
  errorMessage?: string;
};

/** 同じメールで同じ種類のアカウントの行(ソフトデリート済みも)が無いことを確かめ、正規化したメールを返す */
export async function assertEmailAvailability({ account, email, errorMessage }: AssertEmailAvailabilityParams): Promise<string> {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    throw new DomainError("メールアドレスを入力してください", { status: 400 });
  }

  const rows = await db.select({ id: UserTable.id }).from(UserTable).where(normalizedEmailEquals(normalizedEmail)).limit(SAME_EMAIL_LIMIT);
  for (const row of rows) {
    if (await accountKindIs(row.id, account)) {
      throw new DomainError(errorMessage ?? "同じメールアドレスのユーザーが既に存在します", { status: 409 });
    }
  }

  return normalizedEmail;
}

/** 同じメールの行を見る数の上限 */
const SAME_EMAIL_LIMIT = 20;
