// src/domains/core/auth/services/server/identity/backfill/tables.ts
// 表が在るか(閉じたドメインの表は作られていない)。埋め戻し・確かめ・切り替えの命令のバックアップの表選びが読む

import { sql } from "drizzle-orm";

import { db } from "@/lib/drizzle";

export async function tableExists(name: string): Promise<boolean> {
  const rows = (await db.execute(sql`select to_regclass(${name}) is not null as present`)) as unknown as Array<{ present: boolean }>;
  return rows[0]?.present === true;
}
