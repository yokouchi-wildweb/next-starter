// src/domains/core/user/services/server/finders/listBySameMailbox.ts
// 正規化したメールアドレス(@/utils/normalizeEmail)と同じ受信箱の利用者の行を、論理削除の行も含めて読む(server だけ)。
// - Gmail(gmail.com・googlemail.com): 点だけが違うアドレスの行も(D178、索引 users_gmail_mailbox_idx)。既にある点違いの組は 2 行以上になる
// - ほか: ぴったり同じ行だけ(部分一意 users_email_uq が数える行の全部 = 退会・論理削除の行も、D73)
// 呼び手 = auth の重複の確かめ(services/server/duplicates)とメールの変更の確かめ(services/server/account)。
// 管理者が論理削除した人のアドレスも「使われている」と答えるため(読み飛ばすと送信の時に一意にぶつかる)。
// ログインと再設定はここを使わない(入力のアドレスとぴったり同じ人だけ: listActiveByEmail・listActiveByNormalizedEmail)

import { and, asc, desc, inArray, isNull, sql } from "drizzle-orm";

import { USER_REGISTERED_STATUSES } from "@/domains/core/user/constants";
import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { gmailMailboxOf } from "@/utils/gmailMailbox";

import { normalizedEmailEquals, sameGmailMailbox } from "../helpers/emailMatch";

/** 同じ受信箱の行を読む数の上限 */
const SAME_MAILBOX_LIMIT = 20;

/**
 * normalizedEmail は呼び手が正規化した値(ここでは正規化しない)。行の deletedAt で論理削除を見分ける。
 * 並び: ぴったり同じ行 → 本登録済みで生きている行(箱に行が多くても上限で落とさない)→ 作った順
 */
export async function listBySameMailbox(normalizedEmail: string, tx?: DbTransaction): Promise<User[]> {
  if (!normalizedEmail) return [];
  const mailbox = gmailMailboxOf(normalizedEmail);
  const exact = normalizedEmailEquals(normalizedEmail);
  const registered = and(isNull(UserTable.deletedAt), inArray(UserTable.status, [...USER_REGISTERED_STATUSES]));
  const rows = await (tx ?? db)
    .select()
    .from(UserTable)
    .where(mailbox ? sameGmailMailbox(mailbox) : exact)
    .orderBy(...(mailbox ? [desc(sql`(${exact})`), desc(sql`(${registered})`)] : []), asc(UserTable.createdAt))
    .limit(SAME_MAILBOX_LIMIT);
  return rows as User[];
}
