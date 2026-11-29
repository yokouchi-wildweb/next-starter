// scripts/structure/domain/render/entities/profile/presenters.mjs
// プロフィールの登録(D376)の entities/<ロール ID>Profile/presenters.ts の本文

import { toCamelCase, toPascalCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { presenterFor } from "../../../../../../src/lib/domain/node.mjs";
import { profileFileHeader } from "./header.mjs";

const buildOptionsMap = (options = []) => {
  return options
    .map((opt) => `"${String(opt.value)}": "${opt.label ?? opt.value}"`)
    .join(", ");
};

const DATE_FORMATTER = (format) => `formatDateValue(value, "${format}", (val, fmt) => formatDateJa(val, { format: fmt, fallback: null }))`;

/**
 * presenterFor の答えの種類 → プロフィールの presenters.ts の式（null = 項目を出さない）。
 * プロフィールはメディアの表示部品を読まないので、メディア・集まりの項目は出さない（今の生成物どおり）
 */
const FORMATTERS = {
  boolean: () => `formatBoolean(value, "はい", "いいえ")`,
  number: () => `formatNumber(value)`,
  stringArray: () => `formatStringArray(value)`,
  enum: (spec) => `formatEnumLabel(value, { ${buildOptionsMap(spec.options)} })`,
  string: () => `formatString(value)`,
  datetime: () => DATE_FORMATTER("YYYY/MM/DD HH:mm"),
  date: () => DATE_FORMATTER("YYYY/MM/DD"),
  collectionThumbnails: () => null,
  mediaThumbnail: () => null,
  mediaThumbnails: () => null,
};

// 何で表示するかは src/lib/domain/fields/presenterFor.mjs（ドメインの presenters 生成と同じ答え）
const buildFormatter = (field) => {
  const spec = presenterFor(field);
  return FORMATTERS[spec.kind](spec);
};

/**
 * entities/<ロール ID>Profile/presenters.ts を生成
 */
export function renderProfilePresenters(roleConfig, profileConfig) {
  const roleId = roleConfig.id;
  const rolePascal = toPascalCase(roleId);

  const presenterEntries = (profileConfig.fields ?? [])
    .map((field) => {
      const formatter = buildFormatter(field);
      if (formatter === null) {
        return null;
      }
      const camelName = toCamelCase(field.name);
      return `  ${camelName}: ({ value }: { value: unknown }) => ${formatter},`;
    })
    .filter((entry) => entry !== null);

  const body = presenterEntries.length
    ? presenterEntries.join("\n")
    : "  // フィールドなし";

  const content = `${profileFileHeader(roleId, "presenters")}
// ${roleConfig.label}プロフィールのプレゼンター
//
// 元情報: src/domains/core/userProfile/entities/${roleId}Profile/entity.json

import {
  formatBoolean,
  formatDateValue,
  formatEnumLabel,
  formatNumber,
  formatString,
  formatStringArray,
} from "@/lib/domain";
import { formatDateJa } from "@/utils/date";

/**
 * ${roleConfig.label}プロフィールのプレゼンター
 */
export const ${toCamelCase(roleId)}ProfilePresenters = {
${body}
};
`;

  return content;
}
