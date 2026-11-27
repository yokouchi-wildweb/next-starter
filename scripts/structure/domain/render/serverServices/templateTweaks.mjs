// <登録名>Base.ts のテンプレート(Neon / Firestore)の、ドメインの形に応じた差し込みと削り: storage binding と空スキーマ

import { belongsToManyRelations, belongsToRelations } from "../../domain/relations.mjs";
import { AUDIT_LOGGER_IMPORT, auditLiteral, isAuditActive } from "../../spec/audit.mjs";

export function buildStorageBindingImport(mediaFields) {
  if (mediaFields.length === 0) return "";
  return 'import { storageBindingFor } from "@/domains/core/storageObject/services/server/crudBinding";\n';
}

/**
 * createCrudService に渡す storage binding（メディア列 ↔ ファイル台帳）。
 * purpose は registry の AUTO 登録と同じ `<camel>.<field>`。メディア列が無ければ何も出さない
 */
export function buildStorageBindingOption(camel, mediaFields) {
  if (mediaFields.length === 0) return "";
  // 生成するメディア列は 1 列 = 1 ファイル（multi: false）。lib の multi: true は手書きの text[] 列のために残っている
  const entries = mediaFields.map((f) => `    { name: "${f.name}", purpose: "${camel}.${f.name}", multi: false },`).join("\n");
  return [
    "  // メディア列の値（storage ref）をファイル台帳に紐付ける。複製・物理削除時のファイル処理もここで行う",
    `  storage: storageBindingFor("${camel}", [`,
    entries,
    "  ]),",
    "",
  ].join("\n");
}

/** 主の集まりの項目（<登録名>Collections.ts、registry カテゴリが書く）の import。集まりの無いドメインは空 */
export function buildCollectionsImport(hasCollections, camel) {
  return hasCollections ? `import { collections } from "./${camel}Collections";\n` : "";
}

/** createCrudService に渡す collections（登録どうしの集まり）。集まりの無いドメインは空 */
export function buildCollectionsOption(hasCollections) {
  return hasCollections ? "  // 主の集まりの項目（従属の登録の行の並び）を同じ TX で差分同期する。宣言は <登録名>Collections.ts\n  collections,\n" : "";
}

/** 監査ログの recorder の import。audit の無いドメインは空 */
export function buildAuditImport(audit) {
  return isAuditActive(audit) ? AUDIT_LOGGER_IMPORT : "";
}

/** createCrudService に渡す audit（entity.json の audit）。audit の無いドメインは空 */
export function buildAuditOption(audit) {
  return isAuditActive(audit) ? `  // 監査ログ（entity.json の audit）\n  audit: ${auditLiteral(audit)},\n` : "";
}

/** 共有の読みのキャッシュタグ(entity.json の cache の宣言があるドメインだけ、src/lib/crud の option cacheTags) */
export function buildCacheTagsOption(camel, cache) {
  return cache !== undefined ? `  // 書き込みが共有の読みのキャッシュタグを積む（entity.json の cache、決まりの表は pnpm generate cache の src/registry/cacheRuleRegistry.ts）\n  cacheTags: { domain: "${camel}" },\n` : "";
}

/** CreateSchema が空になるか（全フィールドが formInput: "none" かつ belongsTo / belongsToMany が無い） */
export function hasEmptyCreateSchema(config) {
  if (!config) return false;
  if (belongsToRelations(config).length > 0) return false;
  if (belongsToManyRelations(config).length > 0) return false;
  return !(config.fields || []).some((f) => f.formInput !== "none");
}

const PARSE_LINES = [
  /  parseCreate: \(data\) => \w+CreateSchema\.parse\(data\),\n/g,
  /  parseUpdate: \(data\) => \w+UpdateSchema\.parse\(data\),\n/g,
  /  parseUpsert: \(data\) => \w+CreateSchema\.parse\(data\),\n/g,
];

/** 空スキーマ時: Neon の土台のテンプレートから parse / satisfies / 不要 import を除く */
export function stripDrizzleBaseForEmptySchema(content) {
  content = content.replace(/import \{ \w+CreateSchema, \w+UpdateSchema \} from [^\n]+;\n/, "");
  content = content.replace(/import type \{ z \} from "zod";\n/, "");
  content = content.replace(/import type \{ CrudServiceOptions \} from [^\n]+;\n/, "");
  content = content.replace(/\} satisfies CrudServiceOptions<\n\s*z\.infer<typeof \w+CreateSchema>\n>;/, "};");
  for (const pattern of PARSE_LINES) content = content.replace(pattern, "");
  return content;
}

/** 空スキーマ時: Firestore の土台のテンプレートから parse / 不要 import を除く */
export function stripFirestoreBaseForEmptySchema(content) {
  content = content.replace(/import \{ \w+CreateSchema, \w+UpdateSchema \} from [^\n]+;\n/, "");
  for (const pattern of PARSE_LINES) content = content.replace(pattern, "");
  return content;
}
