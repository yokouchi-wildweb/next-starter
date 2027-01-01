// src/domains/core/bankTransferReview/services/server/wrappers/searchCondition.ts
// 管理画面の一覧(searchForAdmin)とタブの件数(countByStatus)が共有する検索語の条件

import { or, sql, type SQL } from "drizzle-orm";

import { PurchaseRequestTable } from "@/domains/core/purchaseRequest/entities/drizzle";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { phoneSearchForms } from "@/domains/core/user/utils/phoneNumber";

/**
 * 承認番号(provider_order_id)・ユーザー名・メール・電話番号を横断する部分一致。空の検索語は undefined。
 * 日本の電話番号は国内の形(090-…)でも当たる。PurchaseRequest と User の JOIN が要る
 */
export function bankTransferReviewSearchCondition(searchQuery: string | null | undefined): SQL | undefined {
  const trimmed = searchQuery?.trim();
  if (!trimmed) return undefined;
  // ILIKE のワイルドカード(% _)をエスケープし、入力をパターンとして読ませない
  const pattern = `%${trimmed.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return or(
    ...[PurchaseRequestTable.provider_order_id, UserTable.name, UserTable.email, UserTable.phoneNumber].map((column) => sql`${column} ILIKE ${pattern}`),
    ...phoneSearchForms(trimmed).map((form) => sql`${UserTable.phoneNumber} ILIKE ${`${form}%`}`),
  );
}
