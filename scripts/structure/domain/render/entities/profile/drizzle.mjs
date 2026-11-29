// scripts/structure/domain/render/entities/profile/drizzle.mjs
// プロフィールの登録(D376)の entities/<ロール ID>Profile/drizzle.ts の本文

import { toPascalCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { PROFILE_USER_LINK, profileTableOf } from "../../../../../../src/lib/domain/node.mjs";
import { generateBelongsToColumns, generateFieldDefinitions } from "./columns.mjs";
import { profileFileHeader } from "./header.mjs";

/** プロフィールの多対多の止め(D354 で中間の表はいつも自分の登録。プロフィールの結びの登録の置き場が決まるまで書けない) */
export const PROFILE_JUNCTION_STOP =
  "プロフィールの belongsToMany はまだ書けません: 多対多の中間の表はいつも自分の登録(D354)ですが、プロフィールの表は core の userProfile にあり、fork がそこへ結びの登録を足せないため置き場が決まっていません(上流・fork とも使っている所は無い)";

/** プロフィールに belongsToMany があれば止める(中間の表は書かない) */
export function assertNoProfileJunction(relations) {
  if ((relations || []).some((r) => r.relationType === "belongsToMany")) throw new Error(PROFILE_JUNCTION_STOP);
}

/**
 * entities/<ロール ID>Profile/drizzle.ts を生成
 */
export function renderProfileDrizzle(roleConfig, profileConfig) {
  const roleId = roleConfig.id;
  const rolePascal = toPascalCase(roleId);
  const tableVar = `${rolePascal}ProfileTable`;
  const tableName = profileTableOf(roleId);

  const { lines: fieldLines, imports } = generateFieldDefinitions(profileConfig.fields);

  // リレーション処理
  const belongsTo = generateBelongsToColumns(
    profileConfig.relations,
    tableName
  );
  assertNoProfileJunction(profileConfig.relations);

  // belongsTo の imports をマージ
  for (const imp of belongsTo.imports) {
    imports.add(imp);
  }

  // リレーション先テーブルの import 文を収集（重複排除）
  const allRelationImports = new Map();
  for (const ri of belongsTo.relationImports) {
    allRelationImports.set(ri.domain, ri.tableVar);
  }

  const relationImportLines = Array.from(allRelationImports.entries())
    .map(
      ([domain, tableVar]) =>
        `import { ${tableVar} } from "@/domains/${domain}/entities/drizzle";`
    )
    .join("\n");
  const relationImportBlock = relationImportLines ? `\n${relationImportLines}` : "";

  // belongsTo FK カラムのブロック
  const belongsToBlock =
    belongsTo.lines.length > 0
      ? `\n  // ==========================================================================
  // リレーション（外部キー）
  // ==========================================================================
${belongsTo.lines.join("\n")}\n`
      : "";

  // 中間テーブルブロック

  const content = `${profileFileHeader(roleId, "drizzle")}
// ${roleConfig.label}（${roleId}）ロール用のプロフィールテーブル
//
// 元情報: src/domains/core/userProfile/entities/${roleId}Profile/entity.json

import { UserTable } from "@/domains/core/user/entities/drizzle";
import { ${Array.from(imports).join(", ")}, pgTable } from "drizzle-orm/pg-core";${relationImportBlock}

/**
 * ${roleConfig.label}プロフィールテーブル
 *
 * @source entities/${roleId}Profile/entity.json
 */
export const ${tableVar} = pgTable("${tableName}", {
  // ==========================================================================
  // システムフィールド（全プロフィールテーブル共通）
  // ==========================================================================
  /** 主キー */
  id: uuid("id").primaryKey().defaultRandom(),
  /** UserTable.id への外部キー（1:1、unique制約で担保） */
  ${PROFILE_USER_LINK.property}: uuid("${PROFILE_USER_LINK.column}")
    .notNull()
    .unique()
    .references(() => UserTable.id, { onDelete: "${PROFILE_USER_LINK.onDelete.toLowerCase()}" }),
${belongsToBlock}
  // ==========================================================================
  // プロフィールフィールド
  // @source entities/${roleId}Profile/entity.json
  // ==========================================================================
${fieldLines.join("\n")}

  // ==========================================================================
  // タイムスタンプ（全プロフィールテーブル共通）
  // ==========================================================================
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

/**
 * ${roleConfig.label}プロフィールの型
 */
export type ${rolePascal}Profile = typeof ${tableVar}.$inferSelect;
export type ${rolePascal}ProfileInsert = typeof ${tableVar}.$inferInsert;
`;

  return content;
}
