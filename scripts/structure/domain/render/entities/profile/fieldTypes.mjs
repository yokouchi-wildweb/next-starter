// scripts/structure/domain/render/entities/profile/fieldTypes.mjs
// プロフィールの登録(D376)の entities/<ロール ID>Profile/fieldTypes.ts の本文

import { toCamelCase, toPascalCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { profileFileHeader } from "./header.mjs";

/**
 * entities/<ロール ID>Profile/fieldTypes.ts を生成
 */
export function renderProfileFieldTypes(roleConfig, profileConfig) {
  const roleId = roleConfig.id;
  const rolePascal = toPascalCase(roleId);

  // options を持つフィールドのみ抽出
  const optionFields = (profileConfig.fields || []).filter(
    (field) => Array.isArray(field.options) && field.options.length > 0
  );

  // options を持つフィールドがなければスキップ
  if (optionFields.length === 0) {
    return null;
  }

  const fieldMeta = optionFields.map((field) => {
    const pascalField = toPascalCase(field.name);
    return {
      name: field.name,
      constantName: `${rolePascal}Profile${pascalField}Options`,
      optionTypeName: `${rolePascal}Profile${pascalField}Option`,
      valueTypeName: `${rolePascal}Profile${pascalField}Value`,
      labelTypeName: `${rolePascal}Profile${pascalField}Label`,
    };
  });

  const blocks = fieldMeta.map((field) => {
    const optionType = `export type ${field.optionTypeName} = FieldConstants["${field.constantName}"][number];`;
    const valueType = `export type ${field.valueTypeName} = ${field.optionTypeName}["value"];`;
    const labelType = `export type ${field.labelTypeName} = ${field.optionTypeName}["label"];`;
    return [optionType, valueType, labelType].join("\n");
  });

  const content = `${profileFileHeader(roleId, "fieldTypes")}
// ${roleConfig.label}プロフィールのフィールド型定義
//
// 元情報: src/domains/core/userProfile/entities/${roleId}Profile/entity.json

type FieldConstants = typeof import("./fieldConstants");

${blocks.join("\n\n")}
`;

  return content;
}
