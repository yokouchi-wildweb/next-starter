// src/domains/core/user/services/server/helpers/emailMatch.ts
// users.email の比べと一意(D73 D91 (a))。保存する形は normalizeEmail(書き手は全部この形で書く: スキーマの email と localCredentials)。
// 1 メール 1 アカウント = 部分一意 users_email_uq(メールの在る行の全部、退会・論理削除の行も)。ぶつかった書き込みは同じ 409 の文に替える
// 呼び手は @/utils/normalizeEmail で正規化した値を渡す

import { and, eq, ne, sql, type SQL } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import { isPgUniqueViolation, type DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";

/** 一意の索引の名前(entity.json の indexes) */
export const USER_EMAIL_UNIQUE_INDEX = "users_email_uq";

/** メールが使われている時の誤り(管理の作成・メールの変更・登録が同じ文を返す) */
export const EMAIL_TAKEN_MESSAGE = "同じメールアドレスのユーザーが既に存在します";

export function emailTakenError(message: string = EMAIL_TAKEN_MESSAGE): DomainError {
  return new DomainError(message, { status: 409 });
}

export function normalizedEmailEquals(normalizedEmail: string): SQL {
  return eq(UserTable.email, normalizedEmail);
}

/**
 * 同じ Gmail の箱の行(D178)。mailbox = @/utils/gmailMailbox の gmailMailboxOf の値。
 * 式と条件は索引 users_gmail_mailbox_idx(entities/user の entity.json・drizzle.ts)と同じ字面にする(違うと索引が効かず全行を読む)
 */
export function sameGmailMailbox(mailbox: string): SQL {
  return sql`(replace(split_part(${UserTable.email}, '@', 1), '.', '') = ${mailbox} and split_part(${UserTable.email}, '@', 2) in ('gmail.com', 'googlemail.com'))`;
}

/** 投げられた誤りが users_email_uq の一意の違反か(制約の名前は誤り自身か cause に載る) */
export function isEmailUniqueViolation(error: unknown): boolean {
  if (!isPgUniqueViolation(error)) return false;
  const constraintOf = (value: unknown): unknown =>
    value && typeof value === "object" && "constraint" in value ? (value as { constraint: unknown }).constraint : undefined;
  const constraint = constraintOf(error) ?? constraintOf((error as { cause?: unknown }).cause);
  if (constraint === USER_EMAIL_UNIQUE_INDEX) return true;
  // crud の層が誤りを包んだ時は文に索引の名前が残る
  const text = [error, (error as { cause?: unknown }).cause].map((e) => (e instanceof Error ? e.message : "")).join(" ");
  return text.includes(USER_EMAIL_UNIQUE_INDEX);
}

/** users のメールを書く処理を包む: 一意の違反は同じ 409 の文(500 にしない) */
export async function withEmailUnique<T>(write: () => Promise<T>, message?: string): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isEmailUniqueViolation(error)) throw emailTakenError(message);
    throw error;
  }
}

/** そのメールの行がほかに無いことを確かめる(書く前の 409。書いた時のぶつかりは withEmailUnique・crud の 409) */
export async function assertEmailFree(
  normalizedEmail: string,
  options: { exceptUserId?: string; tx?: DbTransaction; message?: string } = {},
): Promise<void> {
  const where = options.exceptUserId
    ? and(normalizedEmailEquals(normalizedEmail), ne(UserTable.id, options.exceptUserId))
    : normalizedEmailEquals(normalizedEmail);
  const [row] = await (options.tx ?? db).select({ id: UserTable.id }).from(UserTable).where(where).limit(1);
  if (row) throw emailTakenError(options.message);
}
