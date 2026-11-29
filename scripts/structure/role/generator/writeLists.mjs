// scripts/structure/role/generator/writeLists.mjs
// ロール・プロフィールの一覧（user/extensions/roles.ts・userProfile/extensions/profile*.ts）を丸ごと書く。プロフィールはその登録(D376)から
// 宣言: user・userProfile の extensionPoints.ts（writer: "role:generate"。pnpm generate extensions は書かない）

import fs from "fs";
import path, { dirname } from "path";
import { fileURLToPath } from "url";
import { toCamelCase, toPascalCase } from "../../../../src/lib/stringCase/index.mjs";
import { profileConfigOf } from "../../domain/render/entities/profile/index.mjs";
import { readRoleOverride, requireOverride } from "../overrides.mjs";
import { readProfileRegistrations } from "../profileRegistrations.mjs";
import { isCoreRole, roleFileOf } from "../rolePaths.mjs";
import { generatedHeader } from "./header.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../../../..");
const EXTENSIONS_REL = "src/domains/core/userProfile/extensions";
const EXTENSIONS_DIR = path.join(ROOT_DIR, EXTENSIONS_REL);
const ROLES_LIST_PATH = path.join(ROOT_DIR, "src/domains/core/user/extensions/roles.ts");
const USER_PROFILE = "@/domains/core/userProfile";
const PROFILE_HEADER = generatedHeader("src/domains/core/userProfile/extensionPoints.ts");

/** 一覧の要素の式: 上書きが無ければ JSON の変数のまま、あれば変数に上書きの値を重ねる */
const withOverride = (varName, override) => {
  const entries = Object.entries(override);
  return entries.length === 0 ? varName : `{ ...${varName}, ${entries.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(", ")} }`;
};

/** userProfile/extensions/profileTables.ts: ロール → プロフィールテーブル（searchWithProfile 等が動的に参照する） */
function renderProfileTables(profiles) {
  const tableImports = profiles.map(({ roleId, registration }) => `import { ${toPascalCase(roleId)}ProfileTable } from "${USER_PROFILE}/entities/${registration}/drizzle";`);
  const entries = profiles.map(({ roleId }) => `  ${roleId}: ${toPascalCase(roleId)}ProfileTable,`);
  return [
    PROFILE_HEADER,
    `// ${EXTENSIONS_REL}/profileTables.ts`,
    "",
    'import type { PgTable } from "drizzle-orm/pg-core";',
    "",
    ...tableImports,
    ...(tableImports.length ? [""] : []),
    "export const profileTables: Record<string, PgTable & Record<string, any>> = {",
    ...entries,
    "};",
    "",
  ].join("\n");
}

/** userProfile/extensions/profileSchemas.ts: ロール → プロフィールの Zod スキーマ */
function renderProfileSchemas(profiles) {
  const imports = profiles.map(({ roleId, registration }) => `import { ${toPascalCase(roleId)}ProfileSchema } from "${USER_PROFILE}/entities/${registration}/schema";`);
  const entries = profiles.map(({ roleId }) => `  ${roleId}: ${toPascalCase(roleId)}ProfileSchema,`);
  return [
    PROFILE_HEADER,
    `// ${EXTENSIONS_REL}/profileSchemas.ts`,
    "",
    'import type { z } from "zod";',
    ...imports,
    "",
    "export const profileSchemas: Record<string, z.ZodType> = {",
    ...entries,
    "};",
    "",
  ].join("\n");
}

/**
 * userProfile/extensions/profileConfigs.ts: ロール → プロフィール設定(宣言の写し。client も読むので entity.json は import しない、
 * lint client-no-domain-json)。写す鍵 = ProfileConfig の roleId・fields・tags・searchFields・relations・audit。項目の列の形 column は表だけの事実なので写さない
 */
function renderProfileConfigs(profiles) {
  const entries = profiles.map(({ roleId, config }) => `  ${roleId}: ${JSON.stringify(clientProfileConfig(config), null, 2).replace(/\n/g, "\n  ")} as ProfileConfig,`);
  return [
    PROFILE_HEADER,
    `// ${EXTENSIONS_REL}/profileConfigs.ts`,
    "",
    `import type { ProfileConfig } from "${USER_PROFILE}/types";`,
    "",
    "export const profileConfigs: Record<string, ProfileConfig> = {",
    ...entries,
    "};",
    "",
  ].join("\n");
}

/** client に写すプロフィール設定(項目の column を除く) @param {object} config entity.json */
function clientProfileConfig(config) {
  const profile = profileConfigOf(config);
  return { ...profile, fields: profile.fields.map(({ column: _column, ...field }) => field) };
}

/** userProfile/extensions/profileBases.ts: ロール → プロフィールベース(登録のサービスの土台 services/server/<登録名>Base.ts、ドメインの生成器が書く) */
function renderProfileBases(profiles) {
  return [
    PROFILE_HEADER,
    `// ${EXTENSIONS_REL}/profileBases.ts`,
    "",
    `import type { ProfileBase } from "${USER_PROFILE}/types";`,
    ...profiles.map(({ registration }) => `import { ${registration}Base } from "${USER_PROFILE}/services/server/${registration}Base";`),
    "",
    "export const profileBases: Record<string, ProfileBase> = {",
    ...profiles.map(({ roleId, registration }) => `  ${roleId}: ${registration}Base,`),
    "};",
    "",
  ].join("\n");
}

/** ロールの一覧のファイルにある並び（= pg enum user_role の値の並び。今あるロールは動かさず、新しい ID だけ末尾に足す） */
function readRoleEntries() {
  if (!fs.existsSync(ROLES_LIST_PATH)) return [];
  const content = fs.readFileSync(ROLES_LIST_PATH, "utf8");
  return [...content.matchAll(/^import \w+Role from "@\/domains\/core\/user\/(?:coreRoles|roles)\/([\w-]+)\.role\.json";$/gm)].map(([, id]) => ({ id }));
}

/** 一覧のファイルの ID の並び(並び方の入力の 1 つ。roleOrder.mjs) */
export const registeredRoleIds = () => readRoleEntries().map((entry) => entry.id);

function writeRoles(entries) {
  const varOf = ({ id }) => `${toCamelCase(id)}Role`;
  const overrideOf = ({ id }) => requireOverride(readRoleOverride(roleFileOf(id)));
  const content = [
    generatedHeader("src/domains/core/user/extensionPoints.ts"),
    "// src/domains/core/user/extensions/roles.ts",
    "",
    'import type { RoleConfig } from "@/domains/core/user/types";',
    "",
    ...entries.map((e) => `import ${varOf(e)} from "@/domains/core/user/${isCoreRole(e.id) ? "coreRoles" : "roles"}/${e.id}.role.json";`),
    "",
    "export const roles: readonly RoleConfig[] = [",
    ...entries.map((e) => `  ${withOverride(varOf(e), overrideOf(e))} as RoleConfig,`),
    "];",
    "",
  ].join("\n");
  fs.mkdirSync(path.dirname(ROLES_LIST_PATH), { recursive: true });
  fs.writeFileSync(ROLES_LIST_PATH, content);
}

/**
 * 一覧をこの並びで書く(並びは roleOrder.mjs の orderRoles が決める: 設定の roleOrder → 今の一覧 → 末尾)。
 * 一覧の並びは DB の enum の並び: 今ある値を動かすと drizzle-kit が DROP TYPE と列の書き直しを出す(足すだけなら ADD VALUE)
 */
export function writeRoleList(roleIds) {
  writeRoles(roleIds.map((id) => ({ id })));
}

/** ロールの一覧から外す。外したら true */
export function removeRoleFromList(roleId) {
  const entries = readRoleEntries();
  const kept = entries.filter((e) => e.id !== roleId);
  if (kept.length === entries.length) return false;
  writeRoles(kept);
  return true;
}

/** プロフィールの一覧 4 本を丸ごと書く（プロフィールの登録 entities/<ロール ID>Profile/entity.json の全部） */
export function writeProfileLists() {
  const profiles = readProfileRegistrations();
  fs.mkdirSync(EXTENSIONS_DIR, { recursive: true });
  const write = (name, content) => fs.writeFileSync(path.join(EXTENSIONS_DIR, `${name}.ts`), content);
  write("profileTables", renderProfileTables(profiles));
  write("profileSchemas", renderProfileSchemas(profiles));
  write("profileConfigs", renderProfileConfigs(profiles));
  write("profileBases", renderProfileBases(profiles));
}
