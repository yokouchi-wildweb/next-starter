// scripts/structure/cache の本体: 全部の cache の宣言(登録の entity.json / entity.override.ts の cache、domain.json の cache.reads、D156)から、
// 共有の読みの決まりの表 src/registry/cacheRuleRegistry.ts(型 = src/lib/cacheTags の CacheRuleTable)と、それを lib/crud に渡す結び目
// src/wiring/cacheRules.ts を作る。
// 宣言と世界の読みは scripts/structure/domain の domain/workspace.mjs(readCacheWorld)、検査は checks/cacheDeclarations.mjs・checks/cache.mjs、
// 広げ方と決まりの形は spec/cache.mjs。入口: generate.mjs(書く)・check.mjs(書かずに食い違いを名指す)。規則: README.md

import fs from "node:fs";
import path from "node:path";

import { cacheDeclarationIssues } from "../domain/checks/cacheDeclarations.mjs";
import { readCacheWorld, readDomainRows } from "../domain/domain/workspace.mjs";
import { ruleOfDomainRead, ruleOfRegistration } from "../domain/spec/cache.mjs";
import { tableOfRegistration } from "../registry/serviceRegistry/discover.mjs";
import { PROFILES_DIR_REL, profileRegistrationName, profileTableName } from "../role/generator/generateProfileDrizzle.mjs";

/** 表の置き場(リポの根からの相対) */
export const CACHE_RULE_REGISTRY_FILE = "src/registry/cacheRuleRegistry.ts";
/** 表を lib/crud に渡す結び目(生成物なので手書きの結び目 apiRoute・cronRoute・AppProviders からも読める、D32) */
export const CACHE_RULES_WIRING_FILE = "src/wiring/cacheRules.ts";
/** 生成物の印(頭の行の始まり。前の形の <登録名>CachedReads.ts もこの印で見分けて消す) */
export const GENERATED_MARK = "// 生成物・編集不可: pnpm generate cache が ";
/** 前の形の生成物(登録ごとの包んだ読み、D156 で表に替えた)。印のある物は消す */
const OLD_CACHED_READS_NAME = /^[a-z][A-Za-z0-9]*CachedReads\.ts$/;

const IDENTIFIER_KEY = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** JSON の値 → TS のリテラル(識別子のキーは引用符なし) */
function tsLiteral(value) {
  if (Array.isArray(value)) return `[${value.map(tsLiteral).join(", ")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value).map(([key, inner]) => `${IDENTIFIER_KEY.test(key) ? key : JSON.stringify(key)}: ${tsLiteral(inner)}`);
    return entries.length ? `{ ${entries.join(", ")} }` : "{}";
  }
  return JSON.stringify(value);
}
const byKey = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

/**
 * 検査を通った世界 → 表(登録名 → 決まり、"<ドメイン>.<名>" → 決まり、キャッシュタグを投げる登録、全部の登録 → ドメイン、
 * SQL の表の名前 → 登録(Neon の全部の登録。registered:false の結びの登録も、登録表と同じ読み方 tableOfRegistration。
 * ロールのプロフィールの表も、その登録名 "<ロール ID>Profile" で))
 * @param {ReturnType<typeof readCacheWorld> & { profileRoles?: string[] }} world profileRoles = プロフィール設定のあるロール ID
 * @returns {import("../../../src/lib/cacheTags/types").CacheRuleTable}
 */
export function buildCacheRuleTable({ declarations, registrationsByDomain, registrationNames, entities = new Map(), profileRoles = [] }) {
  const registrations = {};
  const reads = {};
  for (const { row, registration, cache } of declarations) {
    if (!cache) continue;
    if (registration) {
      registrations[registration] = { domain: row.name, ...ruleOfRegistration(registration, cache, registrationsByDomain, registrationNames) };
      continue;
    }
    for (const [name, read] of Object.entries(cache.reads ?? {})) reads[`${row.name}.${name}`] = ruleOfDomainRead(row.name, read, registrationsByDomain, registrationNames);
  }
  const sorted = (table) => Object.fromEntries(Object.entries(table).sort(byKey));
  const all = [...Object.values(registrations), ...Object.values(reads)];
  const invalidated = [...new Set(all.filter((rule) => rule.kind === "tagged").flatMap((rule) => rule.tags))].sort();
  const owners = Object.fromEntries([...registrationsByDomain].flatMap(([domain, names]) => names.map((name) => [name, domain])).sort(byKey));
  const tables = Object.fromEntries(
    [...entities]
      .map(([name, entity]) => [tableOfRegistration(name, entity).table, name])
      .filter(([table]) => table !== null)
      .concat(profileRoles.map((roleId) => [profileTableName(roleId), profileRegistrationName(roleId)]))
      .sort(byKey),
  );
  return { registrations: sorted(registrations), reads: sorted(reads), invalidated, owners, tables, cascades: cascadesOf(entities, tables, profileRoles) };
}

/** 親の行の削除・更新で子の行が変わる外部キーの動き(RESTRICT・NO ACTION は子を変えないので足さない) */
const CASCADING_ACTIONS = new Set(["CASCADE", "SET_NULL", "SET_DEFAULT"]);
const cascades = (action) => typeof action === "string" && CASCADING_ACTIONS.has(action.toUpperCase().replace(/ /g, "_"));

/**
 * 外部キーの連鎖: 親の登録 → 子の登録(孫まで広げる、名前順。D170)。全部の entity.json の
 * relations の belongsTo(onDelete、前の形 onDeleteCascade: true も)と foreignKeys(onDelete・onUpdate、親は references.table を tables で引く)、
 * ロールのプロフィールの表(users への CASCADE)。自分への参照は足さない
 * @param {Map<string, Record<string, any>>} entities
 * @param {Record<string, string>} tables SQL の表の名前 → 登録
 * @param {string[]} profileRoles
 * @returns {Record<string, string[]>}
 */
export function cascadesOf(entities, tables, profileRoles = []) {
  /** @type {Map<string, Set<string>>} 親 → 直の子 */
  const direct = new Map();
  const add = (parent, child) => {
    if (!parent || parent === child) return;
    if (!direct.has(parent)) direct.set(parent, new Set());
    direct.get(parent).add(child);
  };
  for (const [child, entity] of entities) {
    for (const relation of entity.relations ?? []) {
      if (relation?.relationType !== "belongsTo") continue;
      if (cascades(relation.onDelete) || (relation.onDelete === undefined && relation.onDeleteCascade === true)) add(relation.domain, child);
    }
    for (const key of entity.foreignKeys ?? []) {
      if (cascades(key?.onDelete) || cascades(key?.onUpdate)) add(tables[key?.references?.table], child);
    }
  }
  const users = tables.users;
  for (const roleId of profileRoles) add(users, profileRegistrationName(roleId));
  const result = {};
  for (const parent of [...direct.keys()].sort()) {
    const reached = new Set();
    const queue = [...direct.get(parent)];
    while (queue.length > 0) {
      const next = queue.shift();
      if (next === parent || reached.has(next)) continue;
      reached.add(next);
      queue.push(...(direct.get(next) ?? []));
    }
    result[parent] = [...reached].sort();
  }
  return result;
}

/** 表 → cacheRuleRegistry.ts の本文 */
export function renderCacheRuleRegistry(table) {
  const block = (entries) => (entries.length ? `{\n${entries.map(([key, rule]) => `    ${JSON.stringify(key)}: ${tsLiteral(rule)},`).join("\n")}\n  }` : "{}");
  return [
    `${GENERATED_MARK}全部の cache の宣言(登録の entity.json / entity.override.ts の "cache"、domain.json の "cache.reads")から生成する`,
    `// ${CACHE_RULE_REGISTRY_FILE}`,
    "//",
    "// 共有の読みの決まりの表(型と意味: src/lib/cacheTags/types.ts)。registrations = 登録の標準の読み(get・list・search・count)、",
    "// reads = ドメインの手書きの読み(cached.define)、invalidated = 書き込みでキャッシュタグを投げる登録、owners = 全部の登録 → ドメイン、",
    "// tables = SQL の表の名前 → 登録(db の入口が書いた表から登録を引く)、cascades = 外部キーの連鎖の親の登録 → 子の登録(孫まで)。",
    "// tags は登録の名前だけ(行 \"<登録>:<id>\"・全部の行 \"<登録>:*\" の段は src/lib/cacheTags が組む、D155)",
    "",
    'import type { CacheRuleTable } from "@/lib/cacheTags";',
    "",
    "export const cacheRuleRegistry: CacheRuleTable = {",
    `  registrations: ${block(Object.entries(table.registrations))},`,
    `  reads: ${block(Object.entries(table.reads))},`,
    `  invalidated: ${tsLiteral(table.invalidated)},`,
    `  owners: ${block(Object.entries(table.owners ?? {}))},`,
    `  tables: ${block(Object.entries(table.tables ?? {}))},`,
    `  cascades: ${block(Object.entries(table.cascades ?? {}))},`,
    "};",
    "",
  ].join("\n");
}

/** 結び目の本文(表に依らず決まった本文) */
export function renderCacheRulesWiring() {
  return [
    `${GENERATED_MARK}${CACHE_RULE_REGISTRY_FILE} を lib/cacheTags に渡す結び目として生成する`,
    `// ${CACHE_RULES_WIRING_FILE}`,
    "//",
    "// 共有の読みの決まりの表を provideCacheRules で 1 回渡す(lib は登録表を import しない、D126 (3))。crud の cached と入口の消しは呼ばれた時に",
    "// 表を引く(渡っていなければ読みは直に、消しは積んだ物を全部)。読み込むだけで渡す。読む入口(どれも process の中で読みより先に評価される):",
    "// - src/instrumentation.ts(サーバーの起動)・src/wiring/AppProviders.tsx(root の枠 = 全部の画面、build の先描きも)・",
    "//   src/wiring/apiRoute.ts(API の route)・src/wiring/cronRoute.ts(cron の route)・scripts/runner/task・seed(import())",
    "// build の worker では instrumentation の register が走らないので、画面と route の結び目からも読む(注文 96 の写しで確かめた)",
    "",
    'import { provideCacheRules } from "@/lib/cacheTags/server";',
    'import { cacheRuleRegistry } from "@/registry/cacheRuleRegistry";',
    "",
    "provideCacheRules(cacheRuleRegistry);",
    "",
  ].join("\n");
}

/** プロフィール設定(<ロール ID>.profile.json)のあるロール ID(名前順) */
function readProfileRoles(rootDir) {
  const dir = path.join(rootDir, PROFILES_DIR_REL);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith(".profile.json")).map((name) => name.slice(0, -".profile.json".length)).sort();
}

/** 前の形の生成物(印のある <登録名>CachedReads.ts)の置き場 */
function oldCachedReads(rootDir, rows) {
  const found = [];
  for (const row of rows) {
    const dir = path.join(rootDir, row.dir, "services", "server");
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!OLD_CACHED_READS_NAME.test(name)) continue;
      if (fs.readFileSync(path.join(dir, name), "utf8").startsWith(GENERATED_MARK)) found.push(path.join(row.dir, "services", "server", name));
    }
  }
  return found;
}

/**
 * 書く物・消す物・問題を出す(何も書かない)
 * @param {string} rootDir
 * @param {object[]} [rows] ドメインの地区(既定は今の木)
 * @returns {{ problems: string[], writes: Array<{ path: string, content: string }>, removes: string[], declared: number }}
 */
export function planCacheRules(rootDir, rows = readDomainRows(rootDir)) {
  const world = readCacheWorld(rootDir, rows);
  const { issues, declared } = cacheDeclarationIssues(world);
  if (issues.length > 0) return { problems: issues, writes: [], removes: [], declared: 0 };
  const content = renderCacheRuleRegistry(buildCacheRuleTable({ ...world, profileRoles: readProfileRoles(rootDir) }));
  const writes = [
    { path: CACHE_RULE_REGISTRY_FILE, content },
    { path: CACHE_RULES_WIRING_FILE, content: renderCacheRulesWiring() },
  ];
  return { problems: [], writes, removes: oldCachedReads(rootDir, rows), declared: declared.length };
}

/** 生成: 書いて消す。問題があれば何も書かない */
export function generateCacheRules(rootDir) {
  const plan = planCacheRules(rootDir);
  if (plan.problems.length > 0) return { ok: false, lines: [`cache: 問題 ${plan.problems.length} 件(何も書かない)`, ...plan.problems] };
  const lines = [];
  for (const write of plan.writes) {
    const absolute = path.join(rootDir, write.path);
    const before = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : null;
    if (before === write.content) continue;
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, write.content);
    lines.push(`cache: ${before === null ? "作った" : "書き直した"} ${write.path}`);
  }
  for (const rel of plan.removes) {
    fs.rmSync(path.join(rootDir, rel));
    lines.push(`cache: 前の形の生成物を消した ${rel}`);
  }
  lines.push(`cache: 宣言 ${plan.declared} 件`);
  return { ok: true, lines };
}

/** 検査: 書かずに、今の木と生成の結果の食い違いを名指す */
export function checkCacheRules(rootDir) {
  const plan = planCacheRules(rootDir);
  if (plan.problems.length > 0) return { ok: false, lines: [`cache: 問題 ${plan.problems.length} 件`, ...plan.problems] };
  const drift = [];
  for (const write of plan.writes) {
    const absolute = path.join(rootDir, write.path);
    if (!fs.existsSync(absolute)) drift.push(`無い: ${write.path}`);
    else if (fs.readFileSync(absolute, "utf8") !== write.content) drift.push(`宣言と違う: ${write.path}`);
  }
  for (const rel of plan.removes) drift.push(`前の形の生成物が残っている: ${rel}`);
  if (drift.length > 0) return { ok: false, lines: [`cache: 生成物が宣言と食い違う ${drift.length} 件(pnpm generate cache)`, ...drift] };
  return { ok: true, lines: [`cache: 宣言 ${plan.declared} 件、表は宣言どおり`] };
}
