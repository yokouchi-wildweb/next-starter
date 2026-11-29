// scripts/structure/domain/render/entities/profile/columns.mjs
// プロフィールの登録(D376)の drizzle.ts の列の部品: 項目の列と belongsTo の FK 列(drizzle.mjs が表の本文に組む)

import { toCamelCase, toPascalCase, toSnakeCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { columnFunction, columnOptionsLiteral, fieldTypeSpec, isArrayFieldType } from "../../../../../../src/lib/domain/node.mjs";

/**
 * 値をフォーマット（文字列は引用符で囲む）
 */
function formatValue(v) {
  return typeof v === "string" ? `"${v}"` : v;
}

/**
 * onDelete 設定から Drizzle オプション文字列を生成
 */
function buildOnDeleteOption(behavior) {
  switch (behavior) {
    case "CASCADE":
      return ', { onDelete: "cascade" }';
    case "SET_NULL":
      return ', { onDelete: "set null" }';
    case "RESTRICT":
      return ', { onDelete: "restrict" }';
    default:
      return "";
  }
}

/**
 * fieldType から Drizzle のカラム型を生成
 */
function getDrizzleColumnType(field) {
  const { name, fieldType, defaultValue } = field;
  // NULL を許す列は宣言の列の形 column.notNull: false(entity.json の項目の鍵 column、src/lib/domain の COLUMN_KEYS)
  const nullable = field.column?.notNull === false;
  const columnName = toSnakeCase(name);
  const camelName = toCamelCase(name);

  let columnDef = "";
  const hasDefaultValue = defaultValue !== undefined;
  const defaultSuffix = hasDefaultValue ? `.default(${formatValue(defaultValue)})` : "";

  // 列関数と第 2 引数（columnOptions）は型の表（src/lib/domain/fields/fieldTypes.mjs）。プロフィール固有の規則: boolean の列は既定で notNull + default(false)、
  // タイムゾーン付き日時は既定値を付けない、配列はドメインと同じ text[]（空配列既定）、列関数の無い型（enum・表に無い型など）は text 列
  const typeFn = fieldTypeSpec(fieldType).column; // 表の行に列関数が無ければ undefined（型名を列関数にしない）
  const options = columnOptionsLiteral(fieldType);
  if (typeFn === "boolean") {
    // Boolean型はデフォルトで notNull + default(false)
    // NULLを許容したい場合のみ column.notNull: false を明示的に指定
    columnDef = `boolean("${columnName}")`;
    if (nullable) {
      // 明示的にNULLを許容する場合
      if (hasDefaultValue) {
        columnDef += `.default(${defaultValue})`;
      }
    } else {
      // デフォルト: notNull + default(指定値 or false)
      columnDef += `.default(${hasDefaultValue ? defaultValue : false}).notNull()`;
    }
  } else if (typeFn === "timestamp") {
    columnDef = `timestamp("${columnName}"${options ? `, ${options}` : ""})`;
  } else if (isArrayFieldType(fieldType)) {
    columnDef = `text("${columnName}").array().default([])`;
  } else if (typeFn) {
    // import は generateFieldDefinitions が列定義の文字列から拾う（表に新しい列関数を足したらそちらにも足す）
    columnDef = `${typeFn}("${columnName}"${options ? `, ${options}` : ""})${defaultSuffix}`;
  } else {
    columnDef = `text("${columnName}")${defaultSuffix}`;
  }

  return { camelName, columnDef };
}

/**
 * フィールド定義を生成
 */
export function generateFieldDefinitions(fields) {
  const lines = [];
  const imports = new Set(["uuid", "timestamp"]);

  for (const field of fields) {
    const { camelName, columnDef } = getDrizzleColumnType(field);

    if (columnDef.includes("text(")) imports.add("text");
    if (columnDef.includes("integer(")) imports.add("integer");
    if (columnDef.includes("boolean(")) imports.add("boolean");
    if (columnDef.includes("jsonb(")) imports.add("jsonb");
    if (columnDef.includes("varchar(")) imports.add("varchar");
    if (columnDef.includes("doublePrecision(")) imports.add("doublePrecision");
    if (columnDef.includes("bigint(")) imports.add("bigint");
    if (columnDef.includes("numeric(")) imports.add("numeric");
    if (columnDef.includes("date(")) imports.add("date");
    if (columnDef.includes("time(")) imports.add("time");

    lines.push(`  /** ${field.label} */`);
    lines.push(`  ${camelName}: ${columnDef},`);
  }

  return { lines, imports };
}

/**
 * belongsTo リレーションの FK カラム定義を生成
 */
export function generateBelongsToColumns(relations, profileTableName) {
  const lines = [];
  const imports = new Set();
  const relationImports = [];

  const belongsToRels = (relations || []).filter((r) => r.relationType === "belongsTo");
  if (belongsToRels.length === 0) return { lines, imports, relationImports };

  for (const rel of belongsToRels) {
    const relationPascal = toPascalCase(rel.domain);
    const relationCamel = toCamelCase(rel.domain);
    const columnName = toSnakeCase(rel.fieldName);
    const camelName = toCamelCase(rel.fieldName);
    const onDelete = rel.onDelete || "RESTRICT";
    const opt = buildOnDeleteOption(onDelete);

    // FK カラムの型（デフォルトは uuid）
    const colFn = columnFunction(rel.fieldType || "uuid") === "uuid" ? "uuid" : "text";
    imports.add(colFn);

    let line = `  /** ${rel.label} */\n`;
    line += `  ${camelName}: ${colFn}("${columnName}")`;
    if (rel.required) line += ".notNull()";
    line += `\n    .references(() => ${relationPascal}Table.id${opt}),`;
    lines.push(line);

    // import 対象を記録
    relationImports.push({
      domain: relationCamel,
      tableVar: `${relationPascal}Table`,
    });
  }

  return { lines, imports, relationImports };
}
