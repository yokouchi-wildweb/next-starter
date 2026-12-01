// .notices/20261129-200755-profile-registration.profiles.mjs
// 移す道具(区切り profile-registration、D376、一度きり: fork が走らせた後に上流が消す): ロールごとのプロフィールの宣言
// src/domains/core/userProfile/profiles/<ロール>.profile.json を登録 entities/<ロール>Profile/entity.json へ、
// 上書き <ロール>.profile.override.ts を entities/<ロール>Profile/entity.override.ts へ移し、
// 古い生成物 entities/profiles/<ロール>/ を読む import を entities/<ロール>Profile/<種類> へ書き換える。
// - 宣言: label = ロールの表示名 + 「プロフィール」、singular <ロール>_profile、plural <ロール>_profiles、dbEngine Neon、idType uuid、
//   useCreatedAt / useUpdatedAt true、profile { role, tags }、fields は今のまま(nullable: true → column { notNull: false }、nullable は外す。entity.json の項目に無い鍵 = FIELD_KEYS の外は写さず計画に出す)、
//   searchFields / relations / audit も今のまま
// - 照らし: 新しい宣言からドメインの生成器が組む表と、今の表(entities/profiles/<ロール>/drizzle.ts)を getTableConfig の事実で比べる。
//   今の表で NULL を許す列を宣言が NOT NULL に組む時だけ、その項目に column { notNull: false } を足して組み直す(一度も作り直されて
//   いない古い表の形)。ほかの違いは止める
// - import: 古いフォルダの入口(entities/profiles/<ロール> と /index)は名前ごとにその名前を出す種類(drizzle・schema・form・model・
//   presenters・fieldConstants・fieldTypes)へ分け、/<種類> はそのまま新しいフォルダへ。上流の登録(contributorProfile)を読む import も同じ
// - 止める(何も書かない): ロールの定義が無い、知らない鍵、roleId とファイル名の食い違い、今の表が無い・照らしの差がある、書く先の
//   フォルダが既にある、古いフォルダに印(// 生成物・編集不可)の無いファイル、上書きの読めない書き方、入口の import の分けられない形
//   (* as・default・export *)、どの種類も出さない名前
//
// 使い方(fork のリポのルートで、.ts を読むので tsx の上):
//   npx tsx --tsconfig tsconfig.json --import ./scripts/runner/preload/serverOnly.mjs .notices/20261129-200755-profile-registration.profiles.mjs [--write]
//   既定 = 計画だけ。--write = 書く。続けて pnpm forge(表の一式・プロフィールの一覧・登録表・地区の地図を作り直す)
//   何度走らせても同じ結果(2 度目は「済み」)

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import ts from "typescript";

import { profileRegistrationOf, profileSingularOf, profileTableOf } from "../src/lib/domain/node.mjs";
import { FIELD_KEYS } from "../src/lib/domain/definition/declaration.mjs";
import { diffTableFacts, tableFactsOf } from "../scripts/structure/domain-tables/facts.mjs";
import { makeTempDir, renderExpected } from "../scripts/structure/domain-tables/tables.mjs";
import { profileOverrideOf } from "../scripts/structure/domain/domain/declarationOf.mjs";
import { toSnakeCase } from "../src/lib/stringCase/index.mjs";

export const DOMAIN_DIR = "src/domains/core/userProfile";
export const PROFILES_DIR = `${DOMAIN_DIR}/profiles`;
export const OLD_DIR = `${DOMAIN_DIR}/entities/profiles`;
const ROLE_DIRS = ["src/domains/core/user/coreRoles", "src/domains/core/user/roles"];
const READER_ROOTS = ["src", "scripts", "tests"];
const CODE_FILE = /\.(ts|tsx|mts|mjs)$/;
const KINDS = ["drizzle", "schema", "form", "model", "presenters", "fieldConstants", "fieldTypes"];
const PROFILE_KEYS = new Set(["roleId", "fields", "tags", "searchFields", "relations", "audit"]);
const GENERATED_MARK = "// 生成物・編集不可";
const OLD_SPECIFIER = /^(.*\/userProfile\/entities\/)profiles\/([A-Za-z0-9]+)(?:\/([A-Za-z]+))?$/;

const toPosix = (file) => file.split(path.sep).join("/");
const exists = (root, file) => fs.existsSync(path.join(root, file));
const readText = (root, file) => fs.readFileSync(path.join(root, file), "utf8");
const listDir = (root, dir) => (exists(root, dir) ? fs.readdirSync(path.join(root, dir)).sort() : []);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/** ロール ID → ロールの定義(*.role.json)。無ければ null */
function roleOf(root, role) {
  for (const dir of ROLE_DIRS) {
    const file = `${dir}/${role}.role.json`;
    if (exists(root, file)) return JSON.parse(readText(root, file));
  }
  return null;
}

/** 項目の nullable を宣言の列の形へ(true → column { notNull: false }、false → 外すだけ) */
function fieldOf(field) {
  if (!Object.hasOwn(field, "nullable")) return field;
  const { nullable, ...rest } = field;
  return nullable === true ? { ...rest, column: { ...(rest.column ?? {}), notNull: false } } : rest;
}

/**
 * entity.json の項目が持てない鍵(FIELD_KEYS の外、例 maxLength)を外す。古いプロフィールの生成器も読まなかった鍵で、
 * 写すと pnpm check domain-tables が止める(受信箱の注文 20261130-105331)。外した鍵は計画に出す
 * @returns {{ field: object, dropped: string[] }}
 */
function knownKeysOf(field) {
  const dropped = Object.keys(field).filter((key) => !FIELD_KEYS.has(key));
  return { field: Object.fromEntries(Object.entries(field).filter(([key]) => FIELD_KEYS.has(key))), dropped };
}

/** 宣言の項目に移す時に外す鍵: 項目ごとに「fields[<n>] <名前>: 外した鍵」の行(無ければ空) */
export function droppedFieldKeysOf(profile) {
  return (profile.fields ?? []).flatMap((field, index) => {
    const { dropped } = knownKeysOf(fieldOf(field));
    return dropped.length > 0 ? [`fields[${index}] ${field.name}: 消した鍵 ${dropped.join(", ")}(entity.json の項目に無く、どの生成器も読まない)`] : [];
  });
}

/**
 * <ロール>.profile.json → 登録の entity.json
 * @param {object} profile
 * @param {{ label?: string }} role
 */
export function declarationOf(profile, role) {
  const roleId = profile.roleId;
  return {
    label: `${role.label ?? roleId}プロフィール`,
    singular: profileSingularOf(roleId),
    plural: profileTableOf(roleId),
    dbEngine: "Neon",
    idType: "uuid",
    useCreatedAt: true,
    useUpdatedAt: true,
    profile: { role: roleId, tags: profile.tags ?? {} },
    ...(profile.searchFields !== undefined ? { searchFields: profile.searchFields } : {}),
    ...(profile.relations !== undefined ? { relations: profile.relations } : {}),
    ...(profile.audit !== undefined ? { audit: profile.audit } : {}),
    fields: (profile.fields ?? []).map((field) => knownKeysOf(fieldOf(field)).field),
  };
}

/** 照らしの差のうち「今の表は NULL を許す・宣言は NOT NULL」の列名 */
const NOT_NULL_LINE = /: 列 ([a-z0-9_]+) の NOT NULL: 宣言 true \/ 今 false$/;

/**
 * 新しい宣言から組んだ表と今の表の差。NOT NULL だけの違いは項目の column { notNull: false } で直して組み直す
 * @returns {Promise<{ declaration: object, fixed: string[], diff: string[] }>}
 */
async function matchTable({ repoRoot, declaration, registration, running, tempDir }) {
  const table = profileTableOf(declaration.profile.role);
  const render = async (config) => (await renderExpected(repoRoot, { domain: "userProfile", registration, dir: `${DOMAIN_DIR}/entities/${registration}`, config, table }, tempDir)).table;
  const actual = tableFactsOf(running);
  let diff = diffTableFacts(tableFactsOf(await render(declaration)), actual);
  const columns = diff.map((line) => NOT_NULL_LINE.exec(line)?.[1]).filter(Boolean);
  const fixable = new Set(declaration.fields.map((field) => toSnakeCase(field.name)));
  if (columns.length === 0 || !columns.every((column) => fixable.has(column))) return { declaration, fixed: [], diff };
  const next = {
    ...declaration,
    fields: declaration.fields.map((field) => (columns.includes(toSnakeCase(field.name)) ? { ...field, column: { ...(field.column ?? {}), notNull: false } } : field)),
  };
  diff = diffTableFacts(tableFactsOf(await render(next)), actual);
  return { declaration: next, fixed: columns, diff };
}

/** 今の表の読み手の既定: 古いフォルダの drizzle.ts の export から物理名の表 */
function runningLoader(root) {
  return async (role) => {
    const file = path.join(root, OLD_DIR, role, "drizzle.ts");
    if (!fs.existsSync(file)) return null;
    const { getTableConfig, PgTable } = await import("drizzle-orm/pg-core");
    const { is } = await import("drizzle-orm");
    const moduleExports = await import(pathToFileURL(file).href);
    const values = [...Object.values(moduleExports), ...Object.values(moduleExports.default ?? {})];
    return values.find((value) => is(value, PgTable) && getTableConfig(value).name === profileTableOf(role)) ?? null;
  };
}

/** <ロール>.profile.override.ts → entity.override.ts の本文(読めない書き方は problem) */
export function overrideTextOf(fileName, text) {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let literal = null;
  let keys = [];
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly) continue;
    const declaration = ts.isVariableStatement(statement) ? statement.declarationList.declarations[0] : undefined;
    const exported = ts.isVariableStatement(statement) && statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (exported && statement.declarationList.declarations.length === 1 && ts.isIdentifier(declaration.name) && declaration.name.text === "override" && declaration.initializer) {
      let node = declaration.initializer;
      while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) node = node.expression;
      if (ts.isObjectLiteralExpression(node)) {
        literal = node.getText(source);
        keys = node.properties.map((property) => (property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : property.getText(source)));
        continue;
      }
    }
    return { text: null, problem: `${fileName}: 書けるのは import type と export const override = { … } だけです: ${statement.getText(source).split("\n")[0]}` };
  }
  if (literal === null) return { text: null, problem: `${fileName}: export const override = { … } がありません` };
  const next = [
    `// 上書き(fork 所有): 隣の entity.json の tags・searchFields・audit・cache を丸ごと置き換える(点 profileRegistrations)`,
    `import type { ProfileOverride } from "@/domains/userProfile/types";`,
    "",
    `export const entityOverride = ${literal} satisfies ProfileOverride;`,
    "",
  ].join("\n");
  const read = profileOverrideOf(next);
  if (read.problems.length > 0) return { text: null, problem: `${fileName}: ${read.problems.join(" / ")}` };
  const unread = keys.filter((key) => !Object.hasOwn(read.override, key));
  if (unread.length > 0) return { text: null, problem: `${fileName}: 上書きできない鍵 ${unread.join(", ")}` };
  return { text: next, problem: null };
}

/** フォルダの .ts が出す名前 → 種類(drizzle 等)。フォルダが無ければ空 */
function namesToKind(root, dir) {
  const names = new Map();
  for (const kind of KINDS) {
    const file = `${dir}/${kind}.ts`;
    if (!exists(root, file)) continue;
    const source = ts.createSourceFile(file, readText(root, file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    for (const statement of source.statements) {
      const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
      if (exported && ts.isVariableStatement(statement)) statement.declarationList.declarations.forEach((d) => ts.isIdentifier(d.name) && names.set(d.name.text, kind));
      else if (exported && statement.name && ts.isIdentifier(statement.name)) names.set(statement.name.text, kind);
      else if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) statement.exportClause.elements.forEach((e) => names.set(e.name.text, kind));
    }
  }
  return names;
}

/** 読み手のファイル(リポ相対)。古いフォルダと node_modules は外す */
function readerFiles(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.name === "node_modules" || rel === OLD_DIR) continue;
      if (entry.isDirectory()) walk(rel);
      else if (CODE_FILE.test(entry.name)) files.push(rel);
    }
  };
  READER_ROOTS.filter((dir) => exists(root, dir)).forEach(walk);
  return files.sort();
}

/** 相対の import の道 → @ 付きと同じ形に正規化する(古いフォルダを指さなければ null) */
function oldTargetOf(file, specifier) {
  if (specifier.startsWith(".")) {
    const resolved = toPosix(path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier)));
    if (!resolved.startsWith(`${OLD_DIR}/`)) return null;
    const [role, kind] = resolved.slice(OLD_DIR.length + 1).split("/");
    return { role, kind };
  }
  const match = OLD_SPECIFIER.exec(specifier);
  return match ? { role: match[2], kind: match[3] } : null;
}

/** 新しい道(元の道の書き方を保つ: @ 付きは @ 付き、相対は相対) */
function newSpecifierOf(file, specifier, registration, kind) {
  if (specifier.startsWith(".")) {
    const target = `${DOMAIN_DIR}/entities/${registration}/${kind}`;
    const relative = path.posix.relative(path.posix.dirname(file), target);
    return relative.startsWith(".") ? relative : `./${relative}`;
  }
  return specifier.replace(OLD_SPECIFIER, (_, prefix) => `${prefix}${registration}/${kind}`);
}

/**
 * 1 ファイルの古い道の import / export を書き換えた本文(変わらなければ null)
 * @param {(role: string) => Map<string, string>} kindsOf ロール → 名前 → 種類
 */
function rewriteImports(file, text, kindsOf, stops) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  for (const statement of source.statements) {
    if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || !statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const specifier = statement.moduleSpecifier.text;
    const target = oldTargetOf(file, specifier);
    if (!target) continue;
    const registration = profileRegistrationOf(target.role);
    const quote = statement.moduleSpecifier.getText(source)[0];
    const at = `${file}:${source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1}`;
    if (target.kind && target.kind !== "index") {
      if (!KINDS.includes(target.kind)) {
        stops.push(`${at}: ${specifier} の種類 ${target.kind} は新しい登録にありません`);
        continue;
      }
      const start = statement.moduleSpecifier.getStart(source);
      edits.push({ start, end: statement.moduleSpecifier.getEnd(), text: `${quote}${newSpecifierOf(file, specifier, registration, target.kind)}${quote}` });
      continue;
    }
    // 入口(フォルダ・/index): 名前ごとに種類へ分ける
    const kinds = kindsOf(target.role);
    const isImport = ts.isImportDeclaration(statement);
    const clause = isImport ? statement.importClause : null;
    const named = isImport ? clause?.namedBindings : statement.exportClause;
    if ((isImport && (!clause || clause.name)) || !named || !ts.isNamedImports(named) && !ts.isNamedExports(named)) {
      stops.push(`${at}: ${specifier} の入口の読み方(* as・default・export * など)は種類へ分けられません。名前で読む形に直してから走らせてください`);
      continue;
    }
    const groups = new Map();
    let missing = false;
    for (const element of named.elements) {
      const name = (element.propertyName ?? element.name).text;
      const kind = kinds.get(name);
      if (!kind) {
        stops.push(`${at}: ${name} を出す種類が ${registration} にありません`);
        missing = true;
        continue;
      }
      if (!groups.has(kind)) groups.set(kind, []);
      groups.get(kind).push(element.getText(source));
    }
    if (missing) continue;
    const typeOnly = isImport ? clause.isTypeOnly : statement.isTypeOnly;
    const keyword = isImport ? `import${typeOnly ? " type" : ""}` : `export${typeOnly ? " type" : ""}`;
    const lines = KINDS.filter((kind) => groups.has(kind)).map((kind) => `${keyword} { ${groups.get(kind).join(", ")} } from ${quote}${newSpecifierOf(file, specifier, registration, kind)}${quote};`);
    edits.push({ start: statement.getStart(source), end: statement.getEnd(), text: lines.join("\n") });
  }
  if (edits.length === 0) return null;
  let next = text;
  for (const edit of edits.sort((a, b) => b.start - a.start)) next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  return next;
}

/**
 * 計画(書かない)
 * @param {{ root: string, repoRoot?: string, loadRunning?: (role: string) => Promise<import("drizzle-orm/pg-core").PgTable | null>, tempDir?: string }} input
 *   root = 読み書きするリポジトリ、repoRoot = 宣言から表を組む生成器のリポジトリ(既定 root)
 * @returns {Promise<{ lines: string[], stops: string[], writes: Record<string, string>, removes: string[] }>}
 */
export async function planProfiles(input) {
  const root = input.root;
  const repoRoot = input.repoRoot ?? root;
  const loadRunning = input.loadRunning ?? runningLoader(root);
  const tempDir = input.tempDir ?? makeTempDir();
  const lines = [];
  const stops = [];
  const writes = {};
  const removes = [];
  const converted = new Map(); // ロール → 古いフォルダの名前 → 種類(移した後も import の書き換えが読む)

  const jsonFiles = listDir(root, PROFILES_DIR).filter((name) => name.endsWith(".profile.json"));
  for (const name of jsonFiles) {
    const file = `${PROFILES_DIR}/${name}`;
    const role = name.slice(0, -".profile.json".length);
    const at = (message) => stops.push(`${file}: ${message}`);
    const profile = JSON.parse(readText(root, file));
    const unknown = Object.keys(profile).filter((key) => !PROFILE_KEYS.has(key));
    if (unknown.length > 0) at(`知らない鍵 ${unknown.join(", ")}(移す先が決まらない)`);
    if (profile.roleId !== role) at(`roleId ${JSON.stringify(profile.roleId)} がファイル名のロール ${role} と違います`);
    const roleConfig = roleOf(root, role);
    if (!roleConfig) at(`ロール ${role} の定義(${role}.role.json)がありません`);
    const registration = profileRegistrationOf(role);
    const targetDir = `${DOMAIN_DIR}/entities/${registration}`;
    if (exists(root, targetDir)) at(`書く先 ${targetDir} が既にあります`);
    const oldDir = `${OLD_DIR}/${role}`;
    const oldFiles = listDir(root, oldDir).map((entry) => `${oldDir}/${entry}`);
    const unmarked = oldFiles.filter((old) => !readText(root, old).startsWith(GENERATED_MARK));
    if (unmarked.length > 0) at(`古いフォルダに印の無いファイル ${unmarked.join(", ")}(手で書いた物は移す先を決めてから走らせてください)`);
    const overrideFile = `${PROFILES_DIR}/${role}.profile.override.ts`;
    const override = exists(root, overrideFile) ? overrideTextOf(overrideFile, readText(root, overrideFile)) : null;
    if (override?.problem) stops.push(override.problem);
    if (stops.some((stop) => stop.startsWith(`${file}:`)) || override?.problem) continue;

    const running = await loadRunning(role);
    if (!running) {
      at(`今の表 ${profileTableOf(role)} が ${oldDir}/drizzle.ts にありません(pnpm generate role で作ってから走らせてください)`);
      continue;
    }
    const matched = await matchTable({ repoRoot, declaration: declarationOf(profile, roleConfig), registration, running, tempDir });
    if (matched.diff.length > 0) {
      at(`新しい宣言から組んだ表が今の表と違います:\n  ${matched.diff.join("\n  ")}`);
      continue;
    }
    writes[`${targetDir}/entity.json`] = json(matched.declaration);
    if (override) writes[`${targetDir}/entity.override.ts`] = override.text;
    removes.push(file, ...(override ? [overrideFile] : []), ...oldFiles);
    converted.set(role, namesToKind(root, oldDir));
    lines.push(`${file} → ${targetDir}/entity.json(照らしの差 0${matched.fixed.length > 0 ? `、今の表に合わせて NULL を許す列: ${matched.fixed.join(", ")}` : ""})`);
    lines.push(...droppedFieldKeysOf(profile).map((line) => `${file}: ${line}`));
    if (override) lines.push(`${overrideFile} → ${targetDir}/entity.override.ts`);
    lines.push(`${oldDir}/ の生成物 ${oldFiles.length} 本を消す(pnpm forge が ${targetDir}/ に作り直す)`);
  }

  // 古いフォルダの残り: 全部のロールが移れば package.json も消す
  const leftRoles = listDir(root, OLD_DIR).filter((entry) => fs.statSync(path.join(root, OLD_DIR, entry)).isDirectory() && !converted.has(entry));
  if (exists(root, OLD_DIR) && leftRoles.length === 0) {
    for (const entry of listDir(root, OLD_DIR).filter((entry) => !fs.statSync(path.join(root, OLD_DIR, entry)).isDirectory())) removes.push(`${OLD_DIR}/${entry}`);
  }

  // import の書き換え: 移したロールは古いフォルダの名前、上流から来た登録(フォルダが新しい形)はその登録のファイルの名前で分ける
  const kindCache = new Map(converted);
  const kindsOf = (role) => {
    if (!kindCache.has(role)) kindCache.set(role, namesToKind(root, exists(root, `${OLD_DIR}/${role}`) ? `${OLD_DIR}/${role}` : `${DOMAIN_DIR}/entities/${profileRegistrationOf(role)}`));
    return kindCache.get(role);
  };
  const importStops = [];
  for (const file of readerFiles(root)) {
    const text = readText(root, file);
    if (!text.includes("entities/profiles")) continue;
    const next = rewriteImports(file, text, kindsOf, importStops);
    if (next !== null) {
      writes[file] = next;
      lines.push(`${file}: 古いプロフィールのフォルダを読む import を新しい登録へ`);
    }
  }
  stops.push(...importStops);
  if (stops.length === 0 && lines.length === 0) lines.push("移すプロフィールはありません(済み)");
  return { lines, stops, writes, removes };
}

/** 計画を書く(止めがあれば何もしない) */
export function writePlan(root, plan) {
  if (plan.stops.length > 0) throw new Error("止めがあるので書きません");
  for (const [file, text] of Object.entries(plan.writes)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  for (const file of plan.removes) fs.rmSync(path.join(root, file), { force: true });
  for (const dir of [...new Set(plan.removes.map((file) => path.posix.dirname(file)))].sort((a, b) => b.length - a.length)) {
    const full = path.join(root, dir);
    if (fs.existsSync(full) && fs.readdirSync(full).length === 0) fs.rmdirSync(full);
  }
}

async function main() {
  const root = process.cwd();
  const write = process.argv.includes("--write");
  const tempDir = makeTempDir();
  try {
    const plan = await planProfiles({ root, tempDir });
    plan.lines.forEach((line) => console.log(line));
    if (plan.stops.length > 0) {
      console.error(`\n止めました(何も書いていません):\n- ${plan.stops.join("\n- ")}`);
      process.exitCode = 1;
      return;
    }
    if (!write) {
      if (Object.keys(plan.writes).length > 0 || plan.removes.length > 0) console.log("\n計画だけです。書くには --write を付けて走らせてください");
      return;
    }
    writePlan(root, plan);
    if (Object.keys(plan.writes).length > 0 || plan.removes.length > 0) console.log("\n書きました。続けて pnpm forge を走らせてください");
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
