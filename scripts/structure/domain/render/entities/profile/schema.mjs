// scripts/structure/domain/render/entities/profile/schema.mjs
// プロフィールの登録(D376)の entities/<ロール ID>Profile/schema.ts の本文（Zodスキーマ）

import { toCamelCase, toPascalCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { isArrayFieldType, isEmailFieldType, isEnumFieldType, isTextFieldType, isTimestampFieldType, zodType } from "../../../../../../src/lib/domain/node.mjs";
import { profileFileHeader } from "./header.mjs";

// 型 → Zod は型の表（src/lib/domain/fields/fieldTypes.mjs）。プロフィールの日時は必須でも nullableDatetime（ドメインとの違い。今の生成物どおり）
const mapZodType = (fieldType) => zodType(fieldType, false);

let usesEmptyToNull = false;
let usesNullableDatetime = false;

function fieldLine({ name, label, type, required, fieldType }) {
  if (isArrayFieldType(fieldType)) {
    return `  ${name}: ${type}.default([]),`;
  }

  if (isTimestampFieldType(fieldType)) {
    usesNullableDatetime = true;
  }

  const resolvedLabel = label || name;
  const segments = [`  ${name}: ${type}`];

  if (isTextFieldType(fieldType)) {
    segments.push(".trim()");
  }

  if (required && type.startsWith("z.string()") && isTextFieldType(fieldType)) {
    segments.push(`.min(1, { message: "${resolvedLabel}は必須です。" })`);
  }

  if (isEmailFieldType(fieldType)) {
    segments.push(".email()");
  }

  if (!required && isEmailFieldType(fieldType)) {
    segments.push(`.or(z.literal(""))`);
  }

  if (!required) {
    segments.push(".nullish()");
    if (isTextFieldType(fieldType)) {
      usesEmptyToNull = true;
      segments.push(`\n    .transform((value) => emptyToNull(value))`);
    }
  }

  segments.push(",");
  return segments.join("");
}

/**
 * entities/<ロール ID>Profile/schema.ts を生成
 */
export function renderProfileSchema(roleConfig, profileConfig) {
  const roleId = roleConfig.id;
  const rolePascal = toPascalCase(roleId);

  usesEmptyToNull = false;
  usesNullableDatetime = false;
  const lines = [];

  // belongsTo リレーションの FK フィールド
  (profileConfig.relations || []).forEach((rel) => {
    if (rel.relationType !== "belongsTo") return;
    const camelName = toCamelCase(rel.fieldName);
    lines.push(
      fieldLine({
        name: camelName,
        label: rel.label,
        type: "z.string()",
        required: rel.required,
        fieldType: "uuid",
      })
    );
  });

  // フィールド定義
  (profileConfig.fields || []).forEach((f) => {
    if (f.formInput === "none" || f.formInput === "hidden") return;

    if (isEnumFieldType(f.fieldType)) {
      const values = (f.options || []).map((o) => `"${o.value}"`).join(", ");
      lines.push(`  ${toCamelCase(f.name)}: z.enum([${values}])${f.required ? "" : ".nullish()"},`);
    } else {
      const t = mapZodType(f.fieldType);
      lines.push(
        fieldLine({
          name: toCamelCase(f.name),
          label: f.label || f.name,
          type: t,
          required: f.required,
          fieldType: f.fieldType,
        })
      );
    }
  });

  const importStatements = [];
  if (usesEmptyToNull) {
    importStatements.push(`import { emptyToNull } from "@/utils/string";`);
  }
  if (usesNullableDatetime) {
    importStatements.push(`import { nullableDatetime } from "@/lib/domain";`);
  }
  importStatements.push(`import { z } from "zod";`);

  const content = `${profileFileHeader(roleId, "schema")}
// ${roleConfig.label}プロフィールのZodスキーマ
//
// 元情報: src/domains/core/userProfile/entities/${roleId}Profile/entity.json

${importStatements.join("\n")}

/**
 * ${roleConfig.label}プロフィールスキーマ
 */
export const ${rolePascal}ProfileSchema = z.object({
${lines.join("\n")}
});

export type ${rolePascal}ProfileData = z.infer<typeof ${rolePascal}ProfileSchema>;
`;

  return content;
}
