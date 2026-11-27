// src/domains/core/userTag/services/server/userTagBase.ts

import { normalizeEntityDeclaration } from "@/lib/domain";
import type { DomainConfigOptionals } from "@/lib/domain";
import rawConf from "@/domains/userTag/entities/userTag/entity.json";
import { UserTagTable } from "@/domains/core/userTag/entities/drizzle";
import { UserTagCreateSchema, UserTagUpdateSchema } from "@/domains/core/userTag/entities/schema";
import { createCrudService } from "@/lib/crud/server";
import type { CrudServiceOptions } from "@/lib/crud/server";
import type { IdStrategy, OrderBySpec } from "@/lib/crud";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";

const conf = normalizeEntityDeclaration(rawConf) as typeof rawConf & DomainConfigOptionals;

// sortOrderField が設定されている場合、対応するカラムを取得
const sortOrderColumn = conf.sortOrderField
  ? ((UserTagTable as unknown as Record<string, unknown>)[conf.sortOrderField] as AnyPgColumn)
  : undefined;

export const baseOptions = {
  registration: "userTag",
  idType: conf.idType as IdStrategy,
  useCreatedAt: conf.useCreatedAt,
  useUpdatedAt: conf.useUpdatedAt,
  useSoftDelete: conf.useSoftDelete,
  defaultSearchFields: conf.searchFields,
  defaultOrderBy: conf.defaultOrderBy as OrderBySpec,

} satisfies CrudServiceOptions<
  z.infer<typeof UserTagCreateSchema>
>;

// 互換性のためエイリアスもエクスポート
export const userTagServiceOptions = baseOptions;

// NOTE: userTagBase ではスキーマの parse/validation のみに責務を限定すること。
// ドメイン固有のロジック（外部サービス連携や判定処理など）は
// src/domains/userTag/services/server/wrappers/ 以下にラップを作成して差し替えること。

export const userTagBase = createCrudService(UserTagTable, {
  ...baseOptions,
  sortOrderColumn,
  parseCreate: (data) => UserTagCreateSchema.parse(data),
  parseUpdate: (data) => UserTagUpdateSchema.parse(data),
  parseUpsert: (data) => UserTagCreateSchema.parse(data),
});
