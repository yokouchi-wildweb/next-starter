// src/domains/core/auth/services/server/identity/listByIssuer.ts
//
// 発行元で絞った利用者の一覧(ページつき)= auth の公開の口(D15(a))。全件は取らない(page・limit が要る)。
// 身元の表 auth_identities にその発行元の行を持つ利用者(02-5、D29: 古い列 provider_type では絞らない)

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { userService } from "@/domains/core/user/services/server/userService";
import { inArray } from "drizzle-orm";

import { userIdsWithIssuerSql } from "../connections/store";

export type ListByIssuerOptions = {
  /** 1 始まり */
  page: number;
  limit: number;
};

export type ListByIssuerResult = {
  /** 公開の列だけの利用者 */
  results: User[];
  total: number;
};

/** その発行元の身元を持つ利用者の 1 ページ(作成の新しい順) */
export async function listByIssuer(issuer: string, { page, limit }: ListByIssuerOptions): Promise<ListByIssuerResult> {
  const { results, total } = await userService.search({
    page,
    limit,
    extraWhere: inArray(UserTable.id, userIdsWithIssuerSql(issuer)),
    orderBy: [["createdAt", "DESC"]],
  });
  return { results: results as User[], total };
}
