// scripts/structure/domain/render/entities/profile/fieldConstants.mjs
// プロフィールの登録(D376)の entities/<ロール ID>Profile/fieldConstants.ts の本文

import { toCamelCase, toPascalCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { profileFileHeader } from "./header.mjs";

function formatOption(option, indent = 2) {
  const pad = " ".repeat(indent);
  const value = JSON.stringify(option.value);
  const label = JSON.stringify(option.label);
  return `${pad}{ value: ${value}, label: ${label} }`;
}

function formatOptions(options) {
  const body = options.map((option) => formatOption(option)).join(",\n");
  return ["[", body, "] as const"].join("\n");
}

/**
 * entities/<ロール ID>Profile/fieldConstants.ts を生成
 */
export function renderProfileFieldConstants(roleConfig, profileConfig) {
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
      options: field.options.map((option) => ({
        value: option.value,
        label: option.label,
      })),
    };
  });

  const blocks = fieldMeta.map((field) => {
    const optionsLiteral = formatOptions(field.options);
    return `export const ${field.constantName} = ${optionsLiteral};`;
  });

  const content = `${profileFileHeader(roleId, "fieldConstants")}
// ${roleConfig.label}プロフィールのフィールド定数
//
// 元情報: src/domains/core/userProfile/entities/${roleId}Profile/entity.json

${blocks.join("\n\n")}
`;

  return content;
}
