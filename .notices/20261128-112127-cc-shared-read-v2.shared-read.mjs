#!/usr/bin/env node
// .notices/20261128-112127-cc-shared-read-v2.shared-read.mjs
// 区切り cc-shared-read-v2 の移し替えの道具(D126・D127・D155・D156・D163・D165): 共有の読みの作り直しで fork が直す所を書き換える。
// fork のリポのルートで、取り込みと pnpm generate cache の後に走らせる。何度走らせても同じ結果になる(2 回目は書き換え 0)。
//
//   node .notices/20261128-112127-cc-shared-read-v2.shared-read.mjs            # dry-run(既定、書かない)。書き換える物と止まる一覧を出す
//   node .notices/20261128-112127-cc-shared-read-v2.shared-read.mjs --apply    # 書く
//   --root=<dir>(既定 .)
//
// 見る所: src・scripts・tests の .ts/.tsx/.mts/.mjs と、ルートの eslint.config*.mjs、src/domains の entity.json・entity.override.ts・domain.json。
// 見ない所: 生成物(頭の行が「生成物・編集不可」)、上流の lib(src/lib/CATALOG.md の最初の節)、src/domains/core(上流が移し済み)、生成の雛形 src/domains/_template、node_modules。
// registration は展開(...baseOptions)のある options には足さない(展開の中に持つ形。無ければ pnpm typecheck が名指す)。
//
// 書き換える物(TypeScript の構文木・JSON で読み、字面を差し替える):
//  (1) createCrudService(表, { … }) の options に registration が無い → services/server/<名>Base.ts の <名>(同じドメインに entities/<名>/entity.json がある時)を
//      registration: "<名>" として足す(D127)
//  (2) createCrudService の options の cacheTags を消す(全部の crud が登録で積む、option は無くなった)
//  (3) cache の鍵の名前: mode → kind、readsDomains → readsFrom(entity.json の cache、entity.override.ts の cache、domain.json の cache.reads.<名>)
//  (4) markCacheTags(cacheTagOf("x"[, id])…[, cacheRowsTagOf("x")]) が 1 つの登録 x だけ → markCacheTags("x", [id…])(行)・
//      markCacheTags("x")(cacheRowsTagOf がある = 全部の行)・markCacheTags("x", [])(登録だけ)。使わなくなった import は lint が名指す
//  (5) <相手>.execute(sql`…`) の文の頭か WITH の中が INSERT INTO・UPDATE・DELETE FROM・TRUNCATE・MERGE INTO で、書く表が字面の名前で
//      決まりの表 src/registry/cacheRuleRegistry.ts の tables の 1 つの登録に引ける → executeWrite(<相手>, sql`…`, { registration: "<登録>" })。
//      import は今ある `from "@/lib/drizzle"` の import に足す(静的な import が無い = 動的に読む所は止める)
//  (6) mock.module("@/lib/drizzle", { namedExports: { … } }) に executeWrite が無い → executeWrite: async () => [] を足す
//  (7) lint の名前 use-cache/remote-only-generated → use-cache/remote-only-in-lib(eslint-disable の行・設定)
//
// 書き込みと読まない文: DDL(CREATE・ALTER・DROP・COMMENT・GRANT・REVOKE で始まる文、関数の本文 $$…$$ の中も)、select … for update、on conflict do update の update の語
//
// 止める物(書かずに場所と直し方を出す):
//  - registration が引けない createCrudService(<名>Base.ts の外・登録の無い名前・options が object の字面でない)
//  - 登録の cache の get・list・reads、domain.json の cache の reads 以外の鍵(ドメインの既定は無い)、<domain>/cache.json
//  - 別の登録が混ざる・cacheTagOf の外の値を渡す markCacheTags
//  - 書く表が ${…} の式・表 → 登録に無い・2 つ以上の登録を書く execute、書く関数の CALL・DO、静的な import の無いファイルの execute の書き込み
//  - 前の口の呼び手: withAnalyticsCache・invalidateAnalyticsCache・defineSharedRead・readThrough・<登録名>CachedReads の import
//
// fork の手順: dry-run → --apply → 止まる一覧を手で(直し方は各行)→ pnpm generate cache → 開発で UnmarkedWriteError が出た書き込みを executeWrite へ
// (字面で見えない書き込み = 書く関数の select や表の式は、開発の見張りが名指しで止める)

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const CODE_FILE = /\.(ts|tsx|mts|mjs)$/;
const CODE_ROOTS = ["src", "scripts", "tests"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".turbo"]);
const GENERATED_MARK = "生成物・編集不可";
const OLD_LINT = "use-cache/remote-only-generated";
const NEW_LINT = "use-cache/remote-only-in-lib";
const OLD_CACHE_RENAMES = { mode: "kind", readsDomains: "readsFrom" };
const OLD_REGISTRATION_CACHE_KEYS = {
  get: "標準の読み(get・list・search・count)は宣言 1 つで全部に当たる。get を消し、キャッシュする呼び手を service.cached.get に",
  list: "list を消し、キャッシュする呼び手を service.cached.list / search に(limit は呼ぶ所が渡す)",
  reads: "名前付きの読みは無い: domain.json の cache.reads.<名> に { kind, life, readsFrom? } を書き、コードは service.cached.define(名, 中身) で包む",
};
const OLD_MOUTHS = {
  withAnalyticsCache: "自分のドメインの domain.json の cache.reads.<名> に決まりを書き、cachedReadsOf(\"<自分のドメイン>\").define(名, 中身) で包む(@/lib/crud/server)",
  invalidateAnalyticsCache: "消す(書き込みがキャッシュタグを消す。読みの readsFrom に書いた表の書き込みで消える)",
  defineSharedRead: "読みの持ち主の宣言(entity.json の cache・domain.json の cache.reads)と service.cached / cachedReadsOf(…).define に",
  readThrough: "消す(置き場の失敗の直の読みは共有の読みの芯が持つ)",
};

const toPosix = (file) => file.split(path.sep).join("/");
/** 表の鍵か(Object の組み込みの名前 valueOf などを拾わない) */
const has = (table, key) => typeof key === "string" && Object.hasOwn(table, key);

/** 上流の lib(src/lib/CATALOG.md の最初の節の `- src/lib/<名>`) */
function upstreamLibs(root) {
  const file = path.join(root, "src/lib/CATALOG.md");
  if (!existsSync(file)) return new Set();
  const sections = readFileSync(file, "utf8").split(/^## /m).slice(1);
  return new Set([...(sections[0] ?? "").matchAll(/^- src\/lib\/([A-Za-z0-9_-]+)/gm)].map((m) => m[1]));
}

/** 決まりの表の tables(SQL の表の名前 → 登録)を字面で読む */
export function readTables(root) {
  const file = path.join(root, "src/registry/cacheRuleRegistry.ts");
  if (!existsSync(file)) return null;
  const text = readFileSync(file, "utf8");
  const block = text.match(/\n {2}tables: \{([\s\S]*?)\n {2}\},/);
  if (!block) return null;
  return Object.fromEntries([...block[1].matchAll(/"([^"]+)": "([^"]+)"/g)].map((m) => [m[1], m[2]]));
}

function walk(dir, out) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** 字面の差し替え(後ろから) */
function applyEdits(text, edits) {
  let next = text;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  return next;
}

const sourceOf = (file, text) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : file.endsWith(".mjs") ? ts.ScriptKind.JS : ts.ScriptKind.TS);

function visit(node, fn) {
  fn(node);
  ts.forEachChild(node, (child) => visit(child, fn));
}

const lineOf = (source, pos) => source.getLineAndCharacterOfPosition(pos).line + 1;
const propName = (prop) => (prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) ? prop.name.text : undefined);
const isCall = (node, name) => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name;

/** object の字面から 1 つの property を消す編集 */
function removeProperty(object, index) {
  const props = object.properties;
  if (props.length === 1) return { start: object.getStart(), end: object.end, text: "{}" };
  if (index < props.length - 1) return { start: props[index].getFullStart(), end: props[index + 1].getFullStart(), text: "" };
  return { start: props[index - 1].end, end: props[index].end, text: "" };
}

/** object の字面の頭に property を足す編集 */
function prependProperty(object, text) {
  if (object.properties.length === 0) return { start: object.getStart(), end: object.end, text: `{ ${text} }` };
  const first = object.properties[0];
  return { start: first.getStart(), end: first.getStart(), text: `${text}, ` };
}

// --- (2)(1) createCrudService ---------------------------------------------------------------

function crudOptionsOf(node) {
  if (!isCall(node, "createCrudService")) return null;
  return node.arguments[1] ?? null;
}

function removeCacheTagsOption(ctx) {
  const edits = [];
  visit(ctx.source, (node) => {
    const options = crudOptionsOf(node);
    if (!options || !ts.isObjectLiteralExpression(options)) return;
    const index = options.properties.findIndex((prop) => propName(prop) === "cacheTags");
    if (index >= 0) {
      edits.push(removeProperty(options, index));
      ctx.change(`option cacheTags を消した(行 ${lineOf(ctx.source, options.getStart())})`);
    }
  });
  return edits;
}

/** services/server/<名>Base.ts の <名>(同じドメインに entities/<名>/entity.json がある時) */
function registrationOfBaseFile(root, rel) {
  const match = rel.match(/^(src\/domains\/.+)\/services\/server\/([a-z][A-Za-z0-9]*)Base\.ts$/);
  if (!match) return null;
  return existsSync(path.join(root, match[1], "entities", match[2], "entity.json")) ? match[2] : null;
}

function addRegistration(ctx) {
  const edits = [];
  visit(ctx.source, (node) => {
    if (!isCall(node, "createCrudService")) return;
    const options = node.arguments[1];
    const line = lineOf(ctx.source, node.getStart());
    if (options && ts.isObjectLiteralExpression(options) && options.properties.some((prop) => propName(prop) === "registration")) return;
    // 展開(...baseOptions)のある options は registration を展開の中に持ちうる(生成の Base の形)。書かずに通す: 無ければ型の検査が名指す
    if (options && ts.isObjectLiteralExpression(options) && options.properties.some((prop) => ts.isSpreadAssignment(prop))) return;
    const name = registrationOfBaseFile(ctx.root, ctx.rel);
    if (!options || !ts.isObjectLiteralExpression(options) || !name) {
      ctx.stop(line, "createCrudService に registration が無く、登録名を引けない", `options に registration: "<登録名>"(serviceRegistry の鍵 = entities/<登録名>/ のフォルダ名)を書く`);
      return;
    }
    edits.push(prependProperty(options, `registration: "${name}"`));
    ctx.change(`registration: "${name}" を足した(行 ${line})`);
  });
  return edits;
}

// --- (4) markCacheTags -------------------------------------------------------------------------

function rewriteMarkCacheTags(ctx) {
  const edits = [];
  visit(ctx.source, (node) => {
    if (!isCall(node, "markCacheTags")) return;
    const args = node.arguments;
    const line = lineOf(ctx.source, node.getStart());
    // 前の形 = 素のキャッシュタグ(cacheTagOf・cacheRowsTagOf の呼び出し)を渡す物だけ。今の形 markCacheTags(登録, ids?) は見ない
    if (!args.some((arg) => isCall(arg, "cacheTagOf") || isCall(arg, "cacheRowsTagOf"))) return;
    const parts = args.map((arg) => {
      if (isCall(arg, "cacheTagOf") && arg.arguments.length >= 1 && ts.isStringLiteralLike(arg.arguments[0])) {
        return { registration: arg.arguments[0].text, id: arg.arguments[1] ? arg.arguments[1].getText(ctx.source) : null, rows: false };
      }
      if (isCall(arg, "cacheRowsTagOf") && arg.arguments.length === 1 && ts.isStringLiteralLike(arg.arguments[0])) {
        return { registration: arg.arguments[0].text, id: null, rows: true };
      }
      return null;
    });
    const registrations = new Set(parts.map((part) => part?.registration));
    if (parts.length === 0 || parts.includes(null) || registrations.size !== 1) {
      ctx.stop(line, "markCacheTags の素のキャッシュタグを 1 つの登録に直せない", `登録ごとに markCacheTags("<登録>", [ids])(ids 無し = 全部の行、[] = 登録だけ)に分ける`);
      return;
    }
    const [registration] = registrations;
    const ids = parts.filter((part) => part.id !== null).map((part) => part.id);
    const rows = parts.some((part) => part.rows);
    const text = rows ? `markCacheTags("${registration}")` : `markCacheTags("${registration}", [${ids.join(", ")}])`;
    edits.push({ start: node.getStart(), end: node.end, text });
    ctx.change(`markCacheTags を ${text} にした(行 ${line})`);
  });
  return edits;
}

// --- (5) execute の書き込み ----------------------------------------------------------------------

/** sql`…` の字面(${…} は印 \u0000) */
function templateText(node) {
  const template = node.template;
  if (ts.isNoSubstitutionTemplateLiteral(template)) return template.text;
  return template.head.text + template.templateSpans.map((span) => `\u0000${span.literal.text}`).join("");
}

/** 書く表の名前の一覧(null = 書き込みでない)。"\u0000" は式の表 */
export function writeTargetsOf(sqlText) {
  const text = sqlText
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .toLowerCase();
  if (/^\s*(call|do)\b/.test(text)) return { call: true, targets: [] };
  // DDL(関数・trigger・表の定義と権限)は行を書かない。本文の $$…$$ / $tag$…$tag$ の中の INSERT などは定義の字面
  if (/^\s*(create|alter|drop|comment|grant|revoke)\b/.test(text)) return null;
  const unquoted = text.replace(/\$([a-z_]*)\$[\s\S]*?\$\1\$/g, " ").replace(/'(?:[^']|'')*'/g, "''");
  // 書き込みでない update・delete・insert の語: on conflict do update・for update・外部キーの on update / on delete・merge の then update / delete / insert
  const scrubbed = unquoted
    .replace(/\bdo\s+update\b/g, " ")
    .replace(/\bfor\s+(no\s+key\s+)?update\b/g, " ")
    .replace(/\bon\s+(update|delete)\b/g, " ")
    .replace(/\bthen\s+(update|delete|insert)\b/g, " ");
  const targets = [];
  const pattern = /\b(insert\s+into|update|delete\s+from|truncate(?:\s+table)?|merge\s+into)\s+(?:only\s+)?("?[a-z0-9_]+"?(?:\."?[a-z0-9_]+"?)?|\u0000)/g;
  for (const match of scrubbed.matchAll(pattern)) {
    const raw = match[2];
    targets.push(raw === "\u0000" ? raw : raw.replace(/"/g, "").split(".").pop());
  }
  if (/\btruncate\b/.test(scrubbed)) {
    const list = scrubbed.match(/\btruncate(?:\s+table)?\s+([^;]+)/);
    if (list) for (const name of list[1].split(",").slice(1)) targets.push(name.trim().replace(/"/g, "").split(/\s/)[0].split(".").pop());
  }
  return targets.length === 0 ? null : { call: false, targets };
}

function hasStaticDrizzleImport(source) {
  return source.statements.find(
    (statement) => ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === "@/lib/drizzle" && !statement.importClause?.isTypeOnly,
  );
}

function rewriteExecuteWrites(ctx) {
  const edits = [];
  let needsImport = false;
  visit(ctx.source, (node) => {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== "execute") return;
    const [arg] = node.arguments;
    if (node.arguments.length !== 1 || !ts.isTaggedTemplateExpression(arg) || !ts.isIdentifier(arg.tag) || arg.tag.text !== "sql") return;
    const write = writeTargetsOf(templateText(arg));
    if (!write) return;
    const line = lineOf(ctx.source, node.getStart());
    const fix = "executeWrite(相手, sql`…`, { registration: \"<書いた表の登録>\" })(@/lib/drizzle)に";
    if (write.call) return ctx.stop(line, "書く関数の CALL・DO を execute で流している", fix);
    if (write.targets.includes("\u0000")) return ctx.stop(line, "execute の書き込みの表が ${…} の式", fix);
    if (!ctx.tables) return ctx.stop(line, "execute の書き込み(決まりの表 src/registry/cacheRuleRegistry.ts が無い: 先に pnpm generate cache)", fix);
    const missing = write.targets.filter((table) => !has(ctx.tables, table));
    if (missing.length > 0) return ctx.stop(line, `execute の書き込みの表 ${missing.join(", ")} が表 → 登録に無い`, fix);
    const registrations = [...new Set(write.targets.map((table) => ctx.tables[table]))];
    if (registrations.length > 1) return ctx.stop(line, `execute の書き込みが 2 つ以上の登録(${registrations.join(", ")})を書く`, "executeWrite(相手, sql`…`, { registration: [\"<登録>\", …] }) に");
    if (!hasStaticDrizzleImport(ctx.source)) return ctx.stop(line, "execute の書き込み(@/lib/drizzle の静的な import が無いファイル)", "読み込みの形に合わせて executeWrite を取り、" + fix);
    const target = node.expression.expression.getText(ctx.source);
    const typeArgs = node.typeArguments ? `<${node.typeArguments.map((t) => t.getText(ctx.source)).join(", ")}>` : "";
    edits.push({ start: node.getStart(), end: node.end, text: `executeWrite${typeArgs}(${target}, ${arg.getText(ctx.source)}, { registration: "${registrations[0]}" })` });
    needsImport = true;
    ctx.change(`execute の書き込みを executeWrite(registration "${registrations[0]}")にした(行 ${line})`);
  });
  if (needsImport) {
    const declaration = hasStaticDrizzleImport(ctx.source);
    const bindings = declaration.importClause?.namedBindings;
    const has = bindings && ts.isNamedImports(bindings) && bindings.elements.some((element) => element.name.text === "executeWrite");
    if (!has) {
      if (bindings && ts.isNamedImports(bindings)) {
        const first = bindings.elements[0];
        edits.push(first ? { start: first.getStart(), end: first.getStart(), text: "executeWrite, " } : { start: bindings.getStart(), end: bindings.end, text: "{ executeWrite }" });
      } else {
        edits.push({ start: declaration.end, end: declaration.end, text: `\nimport { executeWrite } from "@/lib/drizzle";` });
      }
    }
  }
  return edits;
}

// --- (6) mock ------------------------------------------------------------------------------------

function addMockExecuteWrite(ctx) {
  const edits = [];
  visit(ctx.source, (node) => {
    if (!ts.isCallExpression(node) || node.expression.getText(ctx.source) !== "mock.module") return;
    const [specifier, options] = node.arguments;
    if (!specifier || !ts.isStringLiteralLike(specifier) || specifier.text !== "@/lib/drizzle" || !options || !ts.isObjectLiteralExpression(options)) return;
    const named = options.properties.find((prop) => propName(prop) === "namedExports");
    if (!named || !ts.isPropertyAssignment(named) || !ts.isObjectLiteralExpression(named.initializer)) return;
    if (named.initializer.properties.some((prop) => propName(prop) === "executeWrite")) return;
    edits.push(prependProperty(named.initializer, "executeWrite: async () => []"));
    ctx.change(`@/lib/drizzle の mock に executeWrite を足した(行 ${lineOf(ctx.source, node.getStart())})`);
  });
  return edits;
}

// --- (3) entity.override.ts の cache -------------------------------------------------------------

function renameOverrideCacheKeys(ctx) {
  const edits = [];
  visit(ctx.source, (node) => {
    if (!ts.isPropertyAssignment(node) || propName(node) !== "cache" || !ts.isObjectLiteralExpression(node.initializer)) return;
    for (const prop of node.initializer.properties) {
      const name = propName(prop);
      if (has(OLD_CACHE_RENAMES, name)) {
        edits.push({ start: prop.name.getStart(), end: prop.name.end, text: OLD_CACHE_RENAMES[name] });
        ctx.change(`cache の ${name} を ${OLD_CACHE_RENAMES[name]} にした`);
      }
      if (has(OLD_REGISTRATION_CACHE_KEYS, name)) ctx.stop(lineOf(ctx.source, prop.getStart()), `cache の ${name} は前の形`, OLD_REGISTRATION_CACHE_KEYS[name]);
    }
  });
  return edits;
}

// --- 前の口の呼び手 -------------------------------------------------------------------------------

function reportOldMouths(ctx) {
  visit(ctx.source, (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && /CachedReads$/.test(node.moduleSpecifier.text)) {
      ctx.stop(lineOf(ctx.source, node.getStart()), `前の形の生成物 ${node.moduleSpecifier.text} の import`, "service.cached.get / list / search / count(宣言は登録の entity.json の cache)に");
    }
    if (ts.isIdentifier(node) && has(OLD_MOUTHS, node.text) && !(ts.isImportSpecifier(node.parent) || ts.isPropertyAccessExpression(node.parent))) {
      if (ts.isCallExpression(node.parent) && node.parent.expression === node) ctx.stop(lineOf(ctx.source, node.getStart()), `前の口 ${node.text} の呼び出し`, OLD_MOUTHS[node.text]);
    }
  });
}

// --- 走らせる --------------------------------------------------------------------------------------

const CODE_TRANSFORMS = [removeCacheTagsOption, addRegistration, rewriteMarkCacheTags, rewriteExecuteWrites, addMockExecuteWrite];

/** JSON の鍵の名前を、順を保って替える */
const renameKeys = (object, renames) => Object.fromEntries(Object.entries(object).map(([key, value]) => [has(renames, key) ? renames[key] : key, value]));

function transformJson(rel, text, report) {
  const json = JSON.parse(text);
  const cache = json?.cache;
  if (!cache || typeof cache !== "object") return text;
  let changed = false;
  if (rel.endsWith("/entity.json")) {
    for (const key of Object.keys(cache)) if (has(OLD_REGISTRATION_CACHE_KEYS, key)) report.stop(1, `cache の ${key} は前の形`, OLD_REGISTRATION_CACHE_KEYS[key]);
    if (Object.keys(cache).some((key) => has(OLD_CACHE_RENAMES, key))) {
      json.cache = renameKeys(cache, OLD_CACHE_RENAMES);
      changed = true;
      report.change("cache の mode・readsDomains を kind・readsFrom にした");
    }
  } else {
    for (const key of Object.keys(cache)) {
      if (key !== "reads" && key !== "$comment") report.stop(1, `domain.json の cache.${key} は書けない(ドメインの既定は無い)`, "標準の読みの決まりは各登録の entity.json の cache に、手書きの読みは cache.reads.<名> に { kind, life, readsFrom? } で");
    }
    for (const [name, read] of Object.entries(cache.reads ?? {})) {
      if (read && typeof read === "object" && Object.keys(read).some((key) => has(OLD_CACHE_RENAMES, key))) {
        cache.reads[name] = renameKeys(read, OLD_CACHE_RENAMES);
        changed = true;
        report.change(`cache.reads.${name} の mode・readsDomains を kind・readsFrom にした`);
      }
    }
  }
  if (!changed) return text;
  const indent = text.match(/\n( +)"/)?.[1].length ?? 2;
  return `${JSON.stringify(json, null, indent)}${text.endsWith("\n") ? "\n" : ""}`;
}

/**
 * 道具の本体(試しが呼ぶ)
 * @param {{ root: string, apply?: boolean }} options
 * @returns {{ changes: Array<{ file: string, what: string }>, stops: Array<{ file: string, line: number, what: string, fix: string }>, files: string[] }}
 */
export function run({ root, apply = false }) {
  const libs = upstreamLibs(root);
  const tables = readTables(root);
  const changes = [];
  const stops = [];
  const files = new Set();

  const skipCode = (rel) =>
    rel.startsWith("src/domains/core/") || rel.startsWith("src/domains/_template/") || [...libs].some((lib) => rel.startsWith(`src/lib/${lib}/`)) || rel.startsWith(".notices/");

  const code = CODE_ROOTS.flatMap((dir) => walk(path.join(root, dir), [])).filter((file) => CODE_FILE.test(file));
  const rootConfigs = readdirSync(root).filter((name) => /^eslint\.config.*\.mjs$/.test(name)).map((name) => path.join(root, name));

  for (const file of [...code, ...rootConfigs]) {
    const rel = toPosix(path.relative(root, file));
    if (skipCode(rel)) continue;
    const original = readFileSync(file, "utf8");
    if (original.split("\n", 1)[0].includes(GENERATED_MARK)) continue;
    const report = {
      change: (what) => (changes.push({ file: rel, what }), files.add(rel)),
      stop: (line, what, fix) => stops.push({ file: rel, line, what, fix }),
    };
    let text = original;
    if (text.includes(OLD_LINT)) {
      text = text.split(OLD_LINT).join(NEW_LINT);
      report.change(`lint の名前 ${OLD_LINT} を ${NEW_LINT} にした`);
    }
    const transforms = rel.endsWith("/entity.override.ts") ? [renameOverrideCacheKeys, ...CODE_TRANSFORMS] : CODE_TRANSFORMS;
    for (const transform of transforms) {
      const source = sourceOf(file, text);
      const edits = transform({ root, rel, source, tables, change: report.change, stop: report.stop });
      if (edits.length > 0) text = applyEdits(text, edits);
    }
    reportOldMouths({ root, rel, source: sourceOf(file, text), stop: report.stop });
    if (apply && text !== original) writeFileSync(file, text);
  }

  for (const file of walk(path.join(root, "src/domains"), [])) {
    const rel = toPosix(path.relative(root, file));
    if (rel.startsWith("src/domains/core/")) continue;
    if (/\/cache\.json$/.test(rel) && rel.split("/").length === 4) {
      stops.push({ file: rel, line: 1, what: "廃止した cache.json", fix: "標準の読みは各登録の entity.json の cache、手書きの読みは domain.json の cache.reads.<名> に移して消す" });
      continue;
    }
    if (!/\/entity\.json$/.test(rel) && !/^src\/domains\/[^/]+\/domain\.json$/.test(rel)) continue;
    const original = readFileSync(file, "utf8");
    const report = {
      change: (what) => (changes.push({ file: rel, what }), files.add(rel)),
      stop: (line, what, fix) => stops.push({ file: rel, line, what, fix }),
    };
    let text;
    try {
      text = transformJson(rel, original, report);
    } catch {
      continue; // 読めない宣言は pnpm check domain が名指す
    }
    if (apply && text !== original) writeFileSync(file, text);
  }
  return { changes, stops, files: [...files] };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const apply = process.argv.includes("--apply");
  const root = path.resolve(process.argv.find((arg) => arg.startsWith("--root="))?.slice("--root=".length) ?? ".");
  const { changes, stops, files } = run({ root, apply });
  for (const change of changes) console.log(`${apply ? "書き換えた" : "書き換える"}: ${change.file}: ${change.what}`);
  for (const stop of stops) console.log(`止める: ${stop.file}:${stop.line}: ${stop.what} — ${stop.fix}`);
  console.log(`shared-read: ${files.length} ファイル / 書き換え ${changes.length} / 止める ${stops.length}${apply ? "" : "(dry-run、--apply で書く)"}`);
}
