// src/domains/core/bankTransferReview/services/server/wrappers/countByStatus.ts
//
// 銀行振込レビューの status 別件数を集計するサービス。
// 管理画面のタブ件数表示に使う。検索キーワード指定時は一覧 API と同じ
// ILIKE 横断検索（承認番号 / ユーザー名 / メール / 電話番号）を適用するため、
// PurchaseRequest / User を JOIN してから集計する。

import { count, eq } from "drizzle-orm";

import { db } from "@/lib/drizzle";
import { BankTransferReviewTable } from "@/domains/bankTransferReview/entities/drizzle";
import { BANK_TRANSFER_REVIEW_STATUSES } from "@/domains/bankTransferReview/entities/schema";
import type { BankTransferReviewStatus } from "@/domains/bankTransferReview/entities/model";
import { PurchaseRequestTable } from "@/domains/core/purchaseRequest/entities/drizzle";
import { UserTable } from "@/domains/core/user/entities/drizzle";

import { bankTransferReviewSearchCondition } from "./searchCondition";

export type CountByStatusParams = {
  /** 一覧 API と同じ ILIKE 横断検索を適用するキーワード（任意） */
  searchQuery?: string | null;
};

export type CountByStatusResult = {
  counts: Record<BankTransferReviewStatus, number>;
};

export async function countByStatus(
  params: CountByStatusParams = {},
): Promise<CountByStatusResult> {
  const where = bankTransferReviewSearchCondition(params.searchQuery);

  // status 別の件数を 1 クエリで取得。
  const rows = await db
    .select({
      status: BankTransferReviewTable.status,
      total: count(),
    })
    .from(BankTransferReviewTable)
    .leftJoin(
      PurchaseRequestTable,
      eq(BankTransferReviewTable.purchase_request_id, PurchaseRequestTable.id),
    )
    .leftJoin(UserTable, eq(BankTransferReviewTable.user_id, UserTable.id))
    .where(where)
    .groupBy(BankTransferReviewTable.status);

  // 未集計（0件）の status も 0 で埋めて返す
  const counts = Object.fromEntries(
    BANK_TRANSFER_REVIEW_STATUSES.map((s) => [s, 0]),
  ) as Record<BankTransferReviewStatus, number>;
  for (const row of rows) {
    counts[row.status as BankTransferReviewStatus] = row.total;
  }

  return { counts };
}
