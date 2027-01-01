// src/domains/core/bankTransferReview/services/server/wrappers/bulkImportFromCsv.test.ts
// 振込明細 CSV の実行で行の処理が失敗した時の文(DB と承認の処理は偽物):
// DB の生の文(SQL)は行に入れず決まった文、DomainError はその文。ほかの行は続ける
// 実行: pnpm test src/domains/core/bankTransferReview/services/server/wrappers/bulkImportFromCsv.test.ts
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

const failures = new Map<string, Error>();
const review = (id: string, code: string) => ({
  review: { id },
  purchaseRequest: { provider_order_id: code, payment_amount: 1000 },
});
const rows = [review("r1", "11111111"), review("r2", "22222222"), review("r3", "33333333")];

mock.module("@/lib/drizzle", {
  namedExports: { db: { select: () => ({ from: () => ({ innerJoin: () => ({ where: async () => rows }) }) }) } },
});
mock.module("./confirmReview", {
  namedExports: {
    confirmReview: async ({ reviewId }: { reviewId: string }) => {
      const failure = failures.get(reviewId);
      if (failure) throw failure;
    },
  },
});
mock.module("./escalateToNeedsCheck", { namedExports: { escalateToNeedsCheck: async () => undefined } });

let bulkImportFromCsv: typeof import("./bulkImportFromCsv").bulkImportFromCsv;
before(async () => {
  ({ bulkImportFromCsv } = await import("./bulkImportFromCsv"));
});

test("行の失敗: 生の文は出さず、DomainError の文は出し、ほかの行は続ける", async () => {
  failures.set("r1", new Error('Failed query: update "bank_transfer_reviews" set'));
  failures.set("r2", new DomainError("このレビューは処理済みです"));
  const logged = mock.method(console, "error", () => {});
  const result = await bulkImportFromCsv({
    csvText: "transfer_name,transfer_amount\n11111111 タロウ,1000\n22222222 ジロウ,1000\n33333333 サブロウ,1000\n",
    dryRun: false,
    triggeredBy: "admin",
  });
  logged.mock.restore();
  assert.deepEqual(
    result.rows.map((row) => [row.status, row.message]),
    [
      ["error", "この行を処理できませんでした。時間をおいてもう一度お試しください。"],
      ["error", "このレビューは処理済みです"],
      ["ok", null],
    ],
  );
  assert.equal(logged.mock.callCount(), 2, "元の失敗はサーバーの記録に残す");
});
