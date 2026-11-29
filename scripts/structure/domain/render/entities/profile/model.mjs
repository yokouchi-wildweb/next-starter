// scripts/structure/domain/render/entities/profile/model.mjs
// プロフィールの登録(D376)の entities/<ロール ID>Profile/model.ts の本文

import { toCamelCase, toPascalCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { isEnumFieldType, tsType } from "../../../../../../src/lib/domain/node.mjs";
import { profileFileHeader } from "./header.mjs";

// 型 → TS の型は型の表（src/lib/domain/fields/fieldTypes.mjs）
const mapTsType = (fieldType) => tsType(fieldType);

function addField(lines, name, type, required) {
  if (type.endsWith("[]")) {
    lines.push(`  ${name}: ${type};`);
    return;
  }

  const t = required ? type : `${type} | null`;
  lines.push(`  ${name}: ${t};`);
}

/**
 * entities/<ロール ID>Profile/model.ts を生成
 */
export function renderProfileModel(roleConfig, profileConfig) {
  const roleId = roleConfig.id;
  const rolePascal = toPascalCase(roleId);

  const lines = [];

  // システムフィールド
  lines.push("  /** 主キー */");
  lines.push("  id: string;");
  lines.push("  /** ユーザーID */");
  lines.push("  userId: string;");

  // belongsTo リレーションの FK フィールド
  (profileConfig.relations || []).forEach((rel) => {
    if (rel.relationType !== "belongsTo") return;
    const camelName = toCamelCase(rel.fieldName);
    addField(lines, camelName, "string", rel.required);
  });

  // プロフィールフィールド
  (profileConfig.fields || []).forEach((f) => {
    const camelName = toCamelCase(f.name);
    if (isEnumFieldType(f.fieldType)) {
      const values = (f.options || []).map((o) => `"${o.value}"`).join(" | ");
      addField(lines, camelName, values, f.required);
    } else {
      const t = mapTsType(f.fieldType);
      addField(lines, camelName, t, f.required);
    }
  });

  // タイムスタンプ
  lines.push("  /** 作成日時 */");
  lines.push("  createdAt: Date | null;");
  lines.push("  /** 更新日時 */");
  lines.push("  updatedAt: Date | null;");

  const content = `${profileFileHeader(roleId, "model")}
// ${roleConfig.label}プロフィールのモデル型定義
//
// 元情報: src/domains/core/userProfile/entities/${roleId}Profile/entity.json

/**
 * ${roleConfig.label}プロフィールモデル
 */
export type ${rolePascal}ProfileModel = {
${lines.join("\n")}
};
`;

  return content;
}
