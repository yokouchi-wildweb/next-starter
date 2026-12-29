#!/usr/bin/env node
// .notices/20261229-110058-scenes.lifecycle-required.mjs
// 利用者の節目の受け口 userLifecycle の項目に required を書き込む(区切り scenes)。required は既定の無い必須の鍵になった(今までの既定は true)。
// 使い方(fork のリポのルートで): node .notices/20261229-110058-scenes.lifecycle-required.mjs [--apply]
//   既定は dry-run(書く所と止めた理由を出すだけ)。--apply で書く。何度走らせても同じ結果
// 書き換え: src/**/plugs/userLifecycle/<名前>.ts(x) か <名前>/index.ts(x) の `export const item` のオブジェクトの字面に required が無ければ、
//   先頭に `required: true,`(今までの既定 = 今の動き)を書く。required があれば触らない。上流の項目(src/domains/core/ の下)は触らない
// 止める(書き換えずに理由を出す。手で required: true か false を書く): item の値がオブジェクトの字面でない / spread があって required を読めない
// 他の行・コメント・並びはそのまま(TypeScript の構文木で場所を決め、その 1 か所だけ書き足す)
// fork の手順: 上流のこの区切りを /flux で取り込む → このコマンドを dry-run → 出た所を見て --apply(落とせる項目は手で required: false に)

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const POINT = "userLifecycle";
const UPSTREAM_PREFIX = "src/domains/core/";

function unwrap(expression) {
  let node = expression;
  while (node && (ts.isSatisfiesExpression(node) || ts.isAsExpression(node) || ts.isParenthesizedExpression(node))) {
    node = node.expression;
  }
  return node;
}

const nameOf = (node) => (node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : null);

/** 1 つのファイルの字面を直す: { text, changed, stops } */
export function transformSource(text, fileName = "item.ts") {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const stops = [];
  let edit = null;
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (!statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (nameOf(declaration.name) !== "item") continue;
      const object = unwrap(declaration.initializer);
      if (!object || !ts.isObjectLiteralExpression(object)) {
        stops.push("export const item の値がオブジェクトの字面でない(手で required を書く)");
        continue;
      }
      if (object.properties.some((p) => !ts.isSpreadAssignment(p) && nameOf(p.name) === "required")) continue;
      if (object.properties.some((p) => ts.isSpreadAssignment(p))) {
        stops.push("item に spread があり required を読めない(手で required を書く)");
        continue;
      }
      const first = object.properties[0];
      if (!first) {
        edit = { at: object.getEnd() - 1, insert: " required: true " };
        continue;
      }
      const start = first.getStart(source);
      const lineStart = text.lastIndexOf("\n", start - 1) + 1;
      const indent = text.slice(lineStart, start);
      edit = /^[ \t]*$/.test(indent) ? { at: start, insert: `required: true,\n${indent}` } : { at: start, insert: "required: true, " };
    }
  }
  if (!edit) return { text, changed: false, stops };
  return { text: text.slice(0, edit.at) + edit.insert + text.slice(edit.at), changed: true, stops };
}

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

/** 項目のファイル(src の下の plugs/userLifecycle/<名前>.ts(x) か <名前>/index.ts(x)、試しは除く) */
export function itemFiles(root) {
  const src = join(root, "src");
  if (!existsSync(src)) return [];
  return walk(src, [])
    .map((path) => relative(root, path).split(sep).join("/"))
    .filter((rel) => {
      if (rel.startsWith(UPSTREAM_PREFIX) || /\.test\.|\.d\.ts$/.test(rel) || !/\.tsx?$/.test(rel)) return false;
      const parts = rel.split("/");
      const at = parts.lastIndexOf(POINT);
      if (at < 1 || parts[at - 1] !== "plugs") return false;
      const rest = parts.slice(at + 1);
      return rest.length === 1 || (rest.length === 2 && /^index\.tsx?$/.test(rest[1]));
    })
    .sort();
}

/** リポのルートで走らせる(apply = 書く) */
export function run(root, { apply = false } = {}) {
  return itemFiles(root).map((rel) => {
    const path = join(root, rel);
    const result = transformSource(readFileSync(path, "utf8"), rel);
    if (apply && result.changed) writeFileSync(path, result.text);
    return { path: rel, ...result };
  });
}

function main() {
  const apply = process.argv.slice(2).includes("--apply");
  const results = run(process.cwd(), { apply });
  console.log(`[lifecycle-required] ${apply ? "apply" : "dry-run"}: fork の userLifecycle の項目 ${results.length} 本`);
  for (const r of results) {
    if (r.changed) console.log(`  ${apply ? "書いた" : "書く"}: ${r.path}(required: true)`);
    for (const line of r.stops) console.log(`  止: ${r.path}: ${line}`);
  }
  if (!results.some((r) => r.changed || r.stops.length > 0)) console.log("  することなし(全部 required を書いてある)");
  if (results.some((r) => r.stops.length > 0)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
