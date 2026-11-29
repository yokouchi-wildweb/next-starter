// 生成器が宣言から取り出す物の決まり(純粋: ファイルを読まない。読むのは ./workspace.mjs)。
// - configOfDeclaration: ドメインの主の登録(登録名 = ドメイン名、表 1 つのドメイン)の entity.json
// - registrationConfigOf / generatedRegistrationsOf: 登録ごとの一式(D336)の config と、生成する登録の並び(主が先、あとはフォルダの順)
// - cacheDeclarationsOf: 共有の読みのキャッシュの宣言(登録ごとの entity.json の "cache"、fork の上書き entity.override.ts の cache、domain.json の cache.reads、D353・D156)

import ts from "typescript";

import { literalOf } from "../../../../src/lib/districtMap/index.mjs";
import { ENTITIES_DIR, ENTITY_DECLARATION_FILE, isGeneratedRegistration, primaryRegistrationOf } from "../../../../src/lib/domain/node.mjs";
import { ABOLISHED_CACHE_FILE } from "../spec/cache.mjs";

/** fork の上書きの置き場と export(登録のフォルダの隣、src/lib/domain/extensionPoints.ts の entities) */
const OVERRIDE_FILE = "entity.override.ts";
const OVERRIDE_EXPORT = "entityOverride";

/** 壊れた宣言(JSON として読めない・オブジェクトでない)は例外 */
function assertReadable(declaration) {
  const broken = declaration.problems.filter((problem) => problem.includes("JSON として読めない") || problem.includes("オブジェクトでない"));
  if (broken.length > 0) throw new Error(broken.join("\n"));
}

/**
 * ドメインの主の登録の entity.json の写し。主の登録が無ければ null。壊れた宣言 = 例外
 * @param {{ registrations: { name: string, entity: Record<string, unknown> | null }[], problems: string[] }} declaration readDomain の結果
 */
export function configOfDeclaration(declaration) {
  assertReadable(declaration);
  const registration = primaryRegistrationOf(declaration);
  return registration?.entity ? { ...registration.entity } : null;
}

/**
 * 名前の登録の entity.json の写し(登録ごとの一式の config)。無ければ null。壊れた宣言 = 例外
 * @param {{ registrations: { name: string, entity: Record<string, unknown> | null }[], problems: string[] }} declaration
 * @param {string} name 登録名
 */
export function registrationConfigOf(declaration, name) {
  assertReadable(declaration);
  const registration = declaration.registrations.find((candidate) => candidate.name === name);
  return registration?.entity ? { ...registration.entity } : null;
}

/**
 * 生成する登録の名前の並び(entity.json の generate が false でない物)。主の登録が先、あとはフォルダの順(ドメインに 1 つの物 = seed.ts などは先の登録が書く)
 * @param {{ name: string, registrations: { name: string, entity: Record<string, unknown> | null }[] }} declaration
 * @returns {string[]}
 */
export function generatedRegistrationsOf(declaration) {
  const primary = primaryRegistrationOf(declaration);
  const generated = declaration.registrations.filter(isGeneratedRegistration).map((registration) => registration.name);
  return primary && generated.includes(primary.name) ? [primary.name, ...generated.filter((name) => name !== primary.name)] : generated;
}

/**
 * fork の上書き entity.override.ts の cache(export const entityOverride = { cache: { … } } の字面、実行しない)
 * @param {string} text entity.override.ts の本文
 * @returns {{ cache: unknown, problem: string | null } | null} cache を書いていなければ null
 */
export function overrideCacheOf(text) {
  const source = ts.createSourceFile("entity.override.ts", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== OVERRIDE_EXPORT || !declaration.initializer) continue;
      let node = declaration.initializer;
      while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) node = node.expression;
      if (!ts.isObjectLiteralExpression(node)) return null;
      const property = node.properties.find((p) => ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === "cache");
      if (!property) return null;
      const read = literalOf(property.initializer);
      return read.problem !== undefined ? { cache: undefined, problem: `${OVERRIDE_EXPORT}.cache は字面で書いてください(${read.problem})` } : { cache: read.value, problem: null };
    }
  }
  return null;
}

const isPlainObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
/** 上書きの値の検査(プロフィールの登録の上書きの鍵、点 profileRegistrations。中身の決まりはプロフィールの検査が上書き後の宣言で見る) */
const PROFILE_OVERRIDE_VALUES = {
  tags: { check: (value) => isPlainObject(value) && Object.values(value).every(isStringArray), expected: "{ タグ名: [項目名, ...] }" },
  searchFields: { check: isStringArray, expected: "文字列の配列" },
  audit: { check: isPlainObject, expected: "{ targetType, actionPrefix, ... }" },
};

/**
 * ロールごとのプロフィールの登録(D376)の上書き entity.override.ts の tags・searchFields・audit(字面、実行しない)。
 * cache は登録の上書きと同じ読み(overrideCacheOf)、鍵の許しは pnpm check extensions(点 profileRegistrations の overrideOf)
 * @param {string} text entity.override.ts の本文
 * @returns {{ override: { tags?: Record<string, string[]>, searchFields?: string[], audit?: object }, problems: string[] }}
 */
export function profileOverrideOf(text) {
  const source = ts.createSourceFile(OVERRIDE_FILE, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== OVERRIDE_EXPORT || !declaration.initializer) continue;
      let node = declaration.initializer;
      while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) node = node.expression;
      if (!ts.isObjectLiteralExpression(node)) return { override: {}, problems: [`${OVERRIDE_EXPORT} は { … } で書いてください`] };
      const override = {};
      const problems = [];
      for (const property of node.properties) {
        if (!ts.isPropertyAssignment(property) || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) continue;
        const key = property.name.text;
        if (!Object.hasOwn(PROFILE_OVERRIDE_VALUES, key)) continue;
        const read = literalOf(property.initializer);
        if (read.problem !== undefined) problems.push(`${OVERRIDE_EXPORT}.${key} は字面で書いてください(${read.problem})`);
        else if (!PROFILE_OVERRIDE_VALUES[key].check(read.value)) problems.push(`${OVERRIDE_EXPORT}.${key} は ${PROFILE_OVERRIDE_VALUES[key].expected} で書いてください(今: ${JSON.stringify(read.value)})`);
        else override[key] = read.value;
      }
      return { override, problems };
    }
  }
  return { override: {}, problems: [] };
}

/**
 * プロフィールの登録の宣言に上書きを重ねた物(tags は鍵 profile の中へ、searchFields・audit は宣言の同じ鍵を丸ごと置き換え)。
 * 読み手: ドメインの生成器(検査とサービスの土台)・ロールの生成器(プロフィールの一覧)
 * @param {object} config entity.json
 * @param {string | null} overrideText 隣の entity.override.ts の本文(無ければ null)
 * @returns {{ config: object, problems: string[] }}
 */
export function withProfileOverride(config, overrideText) {
  if (overrideText === null) return { config, problems: [] };
  const { override, problems } = profileOverrideOf(overrideText);
  const { tags, ...rest } = override;
  return { config: { ...config, ...rest, ...(tags !== undefined ? { profile: { ...config.profile, tags } } : {}) }, problems };
}

/**
 * 1 ドメインの cache の宣言(D353・D156): 読みの持ち主の宣言に置く = 登録の標準の読みは登録ごとの entities/<登録名>/entity.json の "cache"
 * (主でない登録も、ドメインの既定を継がない。fork の上書き entity.override.ts の cache はその登録の cache を丸ごと差し替える)、
 * ドメインの手書きの読みは domain.json の "cache"(cache.reads)。cache.json は廃止(あれば止める)
 * @param {{ row: { name: string, dir: string }, declaration: object | null, hasCacheFile: boolean, readOverride: (registration: { dir: string }) => string | null }} input
 *   declaration = readDomain の結果(宣言の無いドメインは null)、readOverride = 登録の entity.override.ts の本文(無ければ null)
 * @returns {Array<{ row: object, registration: string | null, config: object | null, cache: object | null, source: string | null, problem: string | null }>}
 *   registration = null の行はドメイン(domain.json の cache か cache.json の問題)
 */
export function cacheDeclarationsOf({ row, declaration, hasCacheFile, readOverride = () => null }) {
  const found = [];
  const none = { row, registration: null, config: null, cache: null, source: null };
  if (hasCacheFile) found.push({ ...none, problem: `${row.dir}/${ABOLISHED_CACHE_FILE} は廃止(D353): 登録の標準の読みは ${ENTITIES_DIR}/<登録名>/${ENTITY_DECLARATION_FILE} の "cache"、手書きの読みは domain.json の "cache.reads" に書き、${ABOLISHED_CACHE_FILE} を消す` });
  if (declaration?.domain && declaration.domain.cache !== undefined) found.push({ ...none, cache: declaration.domain.cache, source: `${row.dir}/domain.json`, problem: null });
  for (const registration of declaration?.registrations ?? []) {
    const config = registration.entity;
    if (!config) continue;
    const overrideText = readOverride(registration);
    const override = overrideText ? overrideCacheOf(overrideText) : null;
    const at = { ...none, registration: registration.name, config };
    if (override?.problem) {
      found.push({ ...at, problem: `${registration.dir}/${OVERRIDE_FILE}: ${override.problem}` });
      continue;
    }
    if (override) {
      found.push({ ...at, cache: override.cache, source: `${registration.dir}/${OVERRIDE_FILE}`, problem: null });
      continue;
    }
    if (config.cache === undefined) continue;
    found.push({ ...at, cache: config.cache, source: `${registration.dir}/${ENTITY_DECLARATION_FILE}`, problem: null });
  }
  return found;
}
