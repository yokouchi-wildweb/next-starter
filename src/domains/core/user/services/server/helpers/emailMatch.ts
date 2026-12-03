// src/domains/core/user/services/server/helpers/emailMatch.ts
// 正規化したメールで users.email を比べる条件(D91 (a))。保存済みの email はまだ大文字小文字が混じる(02-10 で小文字にそろえる)ので、
// DB の側も lower(normalize(btrim(email), NFC)) にして比べる。索引は無い(02-10 の部分 unique の後に普通の比べに戻す)。
// 呼び手は @/utils/normalizeEmail で正規化した値を渡す

import { sql, type SQL } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";

export function normalizedEmailEquals(normalizedEmail: string): SQL {
  return sql`lower(normalize(btrim(${UserTable.email}), NFC)) = ${normalizedEmail}`;
}
