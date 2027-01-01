// src/domains/core/auth/services/server/signup/mailboxLock.ts
//
// 同じ Gmail の箱(点違い、D178)への本登録の送信を 1 つずつにする錠。点違いの 2 つは DB の一意 users_email_uq にぶつからないので、
// 取引の中で錠を取ってから相手を決め直す(./submit.ts)。取引の終わりで放れる。Gmail でなければ何もしない(一意が最後の守り)

import { sql } from "drizzle-orm";

import type { DbTransaction } from "@/lib/crud/server";
import { gmailMailboxOf } from "@/utils/gmailMailbox";

/** 錠を取ったら true(呼び手は相手を決め直す)。email は正規化した値 */
export async function lockGmailMailbox(email: string, tx: DbTransaction): Promise<boolean> {
  const mailbox = gmailMailboxOf(email);
  if (!mailbox) return false;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`auth_signup_gmail:${mailbox}`}, 0))`);
  return true;
}
