// src/domains/core/providerEvent/entities/providerEventReceipt/model.ts

import type { ProviderEventReceiptTable } from "./drizzle";

/** 受け取りの記録の行 */
export type ProviderEventReceiptRow = typeof ProviderEventReceiptTable.$inferSelect;
