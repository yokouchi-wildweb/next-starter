// src/domains/core/bankTransferReview/services/server/bankTransferReviewBase.ts

import { BankTransferReviewTable } from "@/domains/bankTransferReview/entities/drizzle";
import {
  BankTransferReviewCreateSchema,
  BankTransferReviewUpdateSchema,
} from "@/domains/bankTransferReview/entities/schema";
import { storageBindingFor } from "@/domains/core/storageObject/services/server/crudBinding";
import { createCrudService } from "@/lib/crud/server";
import type { CrudServiceOptions } from "@/lib/crud/server";
import type { z } from "zod";

const baseOptions = {
  registration: "bankTransferReview",
  idType: "uuid",
  useCreatedAt: true,
  useUpdatedAt: true,
  defaultSearchFields: ["user_id", "purchase_request_id", "status"],
  defaultOrderBy: [["submitted_at", "DESC"]],
} satisfies CrudServiceOptions<
  z.infer<typeof BankTransferReviewCreateSchema>
>;

// NOTE: bankTransferReviewBase ではスキーマの parse/validation のみに責務を限定する。
// completePurchase / failPurchase との連動などドメイン固有のロジックは
// services/server/wrappers/ 以下にラップを作成して差し替えること。

// 振込明細画像（ref）をファイル台帳に紐付ける。紐付けは「アップロードした本人」かつ
// 「アップロード時の scopeId（purchase_request.id）がこの行の purchase_request_id と同じ」ときだけ通る
// （他人の画像・別の依頼の画像の流用を防ぐ）
export const storageBinding = storageBindingFor("bankTransferReview", [
  {
    name: "proof_image_url",
    purpose: "purchaseRequest.bankProof",
    multi: false,
    scope: (row) => String(row.purchase_request_id),
  },
]);

export const bankTransferReviewBase = createCrudService(BankTransferReviewTable, {
  ...baseOptions,
  storage: storageBinding,
  parseCreate: (data) => BankTransferReviewCreateSchema.parse(data),
  parseUpdate: (data) => BankTransferReviewUpdateSchema.parse(data),
  parseUpsert: (data) => BankTransferReviewCreateSchema.parse(data),
});
