// src/domains/core/auth/services/server/identity/listByIssuer.ts
//
// 発行元で絞った利用者の一覧(ページつき)= auth の公開の口(D15(a))。全件は取らない(page・limit が要る)。
// 今の列の上では issuer を provider_type の並びに読み替えて絞る(./issuerReading.ts。K3 で身元の表へ)

import type { User } from "@/domains/core/user/entities";
import { userService } from "@/domains/core/user/services/server/userService";

import { providerTypesOfIssuer } from "./issuerReading";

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

/** その発行元の身元を持つ利用者の 1 ページ(作成の新しい順)。知らない発行元は 500 */
export async function listByIssuer(issuer: string, { page, limit }: ListByIssuerOptions): Promise<ListByIssuerResult> {
  const { results, total } = await userService.search({
    page,
    limit,
    where: { field: "providerType", op: "in", value: [...providerTypesOfIssuer(issuer)] },
    orderBy: [["createdAt", "DESC"]],
  });
  return { results: results as User[], total };
}
