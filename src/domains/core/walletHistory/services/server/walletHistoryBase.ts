// src/domains/core/walletHistory/services/server/walletHistoryBase.ts

import { WalletHistoryTable } from "@/domains/core/walletHistory/entities/drizzle";
import { WalletHistoryCreateSchema, WalletHistoryUpdateSchema } from "@/domains/core/walletHistory/entities/schema";
import { createCrudService } from "@/lib/crud/server";
import type { CrudServiceOptions } from "@/lib/crud/server";
import type { z } from "zod";

const baseOptions = {
  registration: "walletHistory",
  idType: "uuid",
  useCreatedAt: true,
  useUpdatedAt: false,
  defaultSearchFields: ["user_id", "type", "request_batch_id"],
  defaultOrderBy: [["createdAt", "DESC"]],
} satisfies CrudServiceOptions<
  z.infer<typeof WalletHistoryCreateSchema>
>;

// NOTE: walletHistoryBase ではスキーマの parse/validation のみに責務を限定すること。
// ドメイン固有のロジック（外部サービス連携や判定処理など）は
// src/domains/walletHistory/services/server/wrappers/ 以下にラップを作成して差し替えること。

export const walletHistoryBase = createCrudService(WalletHistoryTable, {
  ...baseOptions,
  parseCreate: (data) => WalletHistoryCreateSchema.parse(data),
  parseUpdate: (data) => WalletHistoryUpdateSchema.parse(data),
  parseUpsert: (data) => WalletHistoryCreateSchema.parse(data),
});
