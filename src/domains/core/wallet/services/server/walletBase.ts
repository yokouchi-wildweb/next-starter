// src/domains/core/wallet/services/server/walletBase.ts

import { WalletTable } from "@/domains/core/wallet/entities/drizzle";
import { WalletCreateSchema, WalletUpdateSchema } from "@/domains/core/wallet/entities/schema";
import { createCrudService } from "@/lib/crud/server";
import type { CrudServiceOptions } from "@/lib/crud/server";
import type { z } from "zod";

const baseOptions = {
  registration: "wallet",
  idType: "uuid",
  useCreatedAt: false,
  useUpdatedAt: true,
  defaultSearchFields: ["type"],
  defaultOrderBy: [["updatedAt", "DESC"]],
} satisfies CrudServiceOptions<
  z.infer<typeof WalletCreateSchema>
>;

// NOTE: walletBase ではスキーマの parse/validation のみに責務を限定すること。
// ドメイン固有のロジック（外部サービス連携や判定処理など）は
// src/domains/wallet/services/server/wrappers/ 以下にラップを作成して差し替えること。

export const walletBase = createCrudService(WalletTable, {
  ...baseOptions,
  parseCreate: (data) => WalletCreateSchema.parse(data),
  parseUpdate: (data) => WalletUpdateSchema.parse(data),
  parseUpsert: (data) => WalletCreateSchema.parse(data),
});
