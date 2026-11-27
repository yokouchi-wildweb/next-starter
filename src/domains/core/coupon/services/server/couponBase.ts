// src/domains/core/coupon/services/server/couponBase.ts

import { normalizeEntityDeclaration } from "@/lib/domain";
import type { DomainConfigOptionals } from "@/lib/domain";
import rawConf from "@/domains/coupon/entities/coupon/entity.json";
import { CouponTable } from "@/domains/core/coupon/entities/drizzle";
import { CouponCreateSchema, CouponUpdateSchema } from "@/domains/core/coupon/entities/schema";
import { storageBindingFor } from "@/domains/core/storageObject/services/server/crudBinding";
import { createCrudService } from "@/lib/crud/server";
import type { CrudServiceOptions } from "@/lib/crud/server";
import type { IdStrategy, OrderBySpec } from "@/lib/crud";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";

const conf = normalizeEntityDeclaration(rawConf) as typeof rawConf & DomainConfigOptionals;

// sortOrderField が設定されている場合、対応するカラムを取得
const sortOrderColumn = conf.sortOrderField
  ? ((CouponTable as unknown as Record<string, unknown>)[conf.sortOrderField] as AnyPgColumn)
  : undefined;

export const baseOptions = {
  registration: "coupon",
  idType: conf.idType as IdStrategy,
  useCreatedAt: conf.useCreatedAt,
  useUpdatedAt: conf.useUpdatedAt,
  useSoftDelete: conf.useSoftDelete,
  defaultSearchFields: conf.searchFields,
  defaultOrderBy: conf.defaultOrderBy as OrderBySpec,

} satisfies CrudServiceOptions<
  z.infer<typeof CouponCreateSchema>
>;

// 互換性のためエイリアスもエクスポート
export const couponServiceOptions = baseOptions;

// NOTE: couponBase ではスキーマの parse/validation のみに責務を限定すること。
// ドメイン固有のロジック（外部サービス連携や判定処理など）は
// src/domains/coupon/services/server/wrappers/ 以下にラップを作成して差し替えること。

// メディア列の値（storage ref）をファイル台帳に紐付ける。複製・物理削除時のファイル処理もここで行う
export const storageBinding = storageBindingFor("coupon", [
  { name: "image_url", purpose: "coupon.image_url", multi: false },
]);

export const couponBase = createCrudService(CouponTable, {
  ...baseOptions,
  sortOrderColumn,
  storage: storageBinding,
  parseCreate: (data) => CouponCreateSchema.parse(data),
  parseUpdate: (data) => CouponUpdateSchema.parse(data),
  parseUpsert: (data) => CouponCreateSchema.parse(data),
});
