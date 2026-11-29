// scripts/structure/domain/render/entities/profile/index.mjs
// プロフィールの登録(D376、src/domains/core/userProfile/entities/<ロール ID>Profile/entity.json の鍵 profile)の表の一式:
// entities/<登録名>/{drizzle,schema,form,model,presenters}.ts(選択肢の項目があれば fieldConstants.ts・fieldTypes.ts)と、
// 登録のサービスの土台 services/server/<登録名>Base.ts(createProfileBase。登録表の行と userProfile の一覧 profileBases が読む)。
// ユーザーとの結び user_id は宣言に書かず鍵から作る(PROFILE_USER_LINK)。汎用の口・画面・hooks は作らない(管理は /api/profile/[role]/*)

import path from "node:path";
import { toCamelCase, toPascalCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { profileRoleOf } from "../../../../../../src/lib/domain/node.mjs";
import { AUDIT_LOGGER_IMPORT, auditLiteral, isAuditActive } from "../../../spec/audit.mjs";
import { loadRoleConfigs } from "../../../domain/roles.mjs";
import { file } from "../../output.mjs";
import { assertNoProfileJunction, renderProfileDrizzle } from "./drizzle.mjs";
import { renderProfileFieldConstants } from "./fieldConstants.mjs";
import { renderProfileFieldTypes } from "./fieldTypes.mjs";
import { renderProfileForm } from "./form.mjs";
import { profileFileHeaderAt } from "./header.mjs";
import { renderProfileModel } from "./model.mjs";
import { renderProfilePresenters } from "./presenters.mjs";
import { renderProfileSchema } from "./schema.mjs";

/**
 * 宣言(entity.json)→ 今のプロフィール設定の形(ProfileConfig: roleId・fields・tags・searchFields・relations・audit)
 * @param {object} config entity.json
 */
export function profileConfigOf(config) {
  const roleId = profileRoleOf(config);
  return {
    roleId,
    fields: config.fields ?? [],
    tags: config.profile?.tags ?? {},
    ...(config.searchFields !== undefined ? { searchFields: config.searchFields } : {}),
    ...(config.relations !== undefined ? { relations: config.relations } : {}),
    ...(config.audit !== undefined ? { audit: config.audit } : {}),
  };
}

/** belongsTo の関連の createProfileBase の選択肢のリテラル(関連の表は @/domains/<関連>/entities/drizzle から) */
function belongsToOptions(relations) {
  const items = (relations ?? []).filter((relation) => relation.relationType === "belongsTo").map((relation) => ({
    domain: toCamelCase(relation.domain),
    tableVar: `${toPascalCase(relation.domain)}Table`,
    literal: [
      "      {",
      `        field: "${toCamelCase(relation.fieldName).replace(/Id$/, "")}",`,
      `        foreignKey: "${toCamelCase(relation.fieldName)}",`,
      `        table: ${toPascalCase(relation.domain)}Table,`,
      "      }",
    ].join("\n"),
  }));
  return items;
}

/**
 * services/server/<登録名>Base.ts の本文
 * @param {string} registration 登録名
 * @param {ReturnType<typeof profileConfigOf>} profile
 */
export function renderProfileBase(registration, profile) {
  const tableVar = `${toPascalCase(profile.roleId)}ProfileTable`;
  assertNoProfileJunction(profile.relations);
  const relations = belongsToOptions(profile.relations);
  const tableImports = new Map();
  for (const { domain, tableVar: relationTable } of relations) {
    if (!tableImports.has(domain)) tableImports.set(domain, new Set());
    tableImports.get(domain).add(relationTable);
  }
  const options = [
    `  registration: "${registration}",`,
    `  defaultSearchFields: ${JSON.stringify(profile.searchFields)},`,
    ...(isAuditActive(profile.audit) ? [`  audit: ${auditLiteral(profile.audit)},`] : []),
    ...(relations.length > 0 ? [`  belongsToRelations: [\n${relations.map((relation) => relation.literal.replace(/^ {2}/gm, "")).join(",\n")}\n  ],`] : []),
  ].filter((line) => !line.includes("defaultSearchFields: undefined"));
  return [
    profileFileHeaderAt(`services/server/${registration}Base`),
    "",
    'import { createProfileBase } from "@/domains/core/userProfile/utils/createProfileBase";',
    ...(isAuditActive(profile.audit) ? [AUDIT_LOGGER_IMPORT.trimEnd()] : []),
    `import { ${tableVar} } from "@/domains/core/userProfile/entities/${registration}/drizzle";`,
    ...[...tableImports].map(([domain, vars]) => `import { ${[...vars].join(", ")} } from "@/domains/${domain}/entities/drizzle";`),
    "",
    `export const ${registration}Base = createProfileBase(${tableVar}, {`,
    ...options,
    "});",
    "",
  ].join("\n");
}

/**
 * @param {import("../../../domain/context.mjs").DomainContext} ctx
 * @param {import("../../../domain/workspace.mjs").Workspace} workspace
 * @returns {import("../../output.mjs").Output[]}
 */
export function renderProfileRegistration(ctx, workspace) {
  const registration = ctx.camel;
  const profile = profileConfigOf(ctx.config);
  const role = loadRoleConfigs(workspace).get(profile.roleId);
  const roleConfig = { id: profile.roleId, label: role?.label ?? profile.roleId };
  const out = (rel) => path.join(ctx.dir, rel);
  const texts = [
    ["drizzle", renderProfileDrizzle(roleConfig, profile)],
    ["schema", renderProfileSchema(roleConfig, profile)],
    ["form", renderProfileForm(roleConfig, profile)],
    ["model", renderProfileModel(roleConfig, profile)],
    ["presenters", renderProfilePresenters(roleConfig, profile)],
    ["fieldConstants", renderProfileFieldConstants(roleConfig, profile)],
    ["fieldTypes", renderProfileFieldTypes(roleConfig, profile)],
  ].filter(([, text]) => text !== null);
  return [
    ...texts.map(([kind, text]) => file(out(path.join("entities", registration, `${kind}.ts`)), text, { label: `プロフィールの ${kind}.ts を生成しました` })),
    file(out(path.join("services", "server", `${registration}Base.ts`)), renderProfileBase(registration, profile), { label: "プロフィールのサービスの土台を生成しました" }),
  ];
}
