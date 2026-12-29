#!/usr/bin/env node
// .notices/20261229-111541-scene-hooks.complete-hooks.mjs
// 購入完了ポストフック(受け口 purchaseRequestCompleteHooks)の項目を、場面『購入の完了』の項目の形に書き換える(区切り scene-hooks)。
// 使い方(fork のリポのルートで): node .notices/20261229-111541-scene-hooks.complete-hooks.mjs [--apply]
//   既定は dry-run(書く所と止めた理由を出すだけ)。--apply で書く。何度走らせても同じ結果(書き換え済みの項目は触らない)
// 書き換え: src/**/plugs/purchaseRequestCompleteHooks/<名前>.ts(x) か <名前>/index.ts(x) の
//   export const hook: PurchaseCompleteHook = { key, priority?, handler } →
//   export const item: PurchaseCompletedItem = { required: false(今の動き = 失敗しても購入は止めない), order?: <priority>, tx: <handler> }
//   - handler の引数の分割代入 ({ purchaseRequest, walletResult, tx }) は ({ purchaseRequest, walletResult }, tx) に(tx の別名もそのまま)
//   - key は消す(label は <ドメイン>/<名前> になる)。import の型と取り込み元も新しい物に
// 止める(そのファイルは書き換えずに理由を出す。手で直す): hook の値がオブジェクトの字面でない / spread / handler の引数が分割代入でない
//   (params.tx を読めない)か型の注釈がある / PurchaseCompleteHookParams など他の型を使う / 知らない鍵
// 他の行・コメント・並びはそのまま(TypeScript の構文木で場所を決め、その所だけ書き換える)
// fork の手順: 上流のこの区切りを /flux で取り込む → このコマンドを dry-run → 出た所を見て --apply(購入ごと戻したい項目は手で required: true に)

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const POINT = "purchaseRequestCompleteHooks";
const UPSTREAM_PREFIX = "src/domains/core/";
const OLD_TYPE = "PurchaseCompleteHook";
const NEW_TYPE = "PurchaseCompletedItem";
const OLD_MODULE = /purchaseRequest\/services\/server\/hooks\/purchaseCompleteHookRegistry$/;
const NEW_MODULE = "@/domains/core/purchaseRequest/types/completed";

function unwrap(expression) {
  let node = expression;
  while (node && (ts.isSatisfiesExpression(node) || ts.isAsExpression(node) || ts.isParenthesizedExpression(node))) {
    node = node.expression;
  }
  return node;
}

const nameOf = (node) => (node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : null);

/** 1 つのファイルの字面を直す: { text, changed, stops } */
export function transformSource(text, fileName = "hook.ts") {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const stops = [];
  const edits = [];
  const replace = (start, end, insert) => edits.push({ start, end, insert });
  let found = false;

  // 型の名前を新しい物に(注釈・satisfies・as の中の型の参照)
  const renameTypeRefs = (node) => {
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === OLD_TYPE) {
      replace(node.typeName.getStart(source), node.typeName.getEnd(), NEW_TYPE);
    }
    ts.forEachChild(node, renameTypeRefs);
  };

  /** handler の関数の引数を (event, tx) に */
  const rewriteParams = (fn) => {
    const first = fn.parameters[0];
    if (!first) return true;
    if (!ts.isObjectBindingPattern(first.name) || first.type) {
      stops.push("handler の引数が型の注釈の無い分割代入でない(手で (event, tx) の 2 つに直す)");
      return false;
    }
    const elements = first.name.elements;
    const txElement = elements.find((e) => nameOf(e.propertyName ?? e.name) === "tx");
    if (elements.some((e) => e.dotDotDotToken)) {
      stops.push("handler の引数に ...rest がある(手で (event, tx) の 2 つに直す)");
      return false;
    }
    if (!txElement) return true;
    const local = nameOf(txElement.name);
    if (!local) {
      stops.push("handler の引数の tx を読めない(手で (event, tx) の 2 つに直す)");
      return false;
    }
    const rest = elements.filter((e) => e !== txElement).map((e) => e.getText(source));
    replace(first.name.getStart(source), first.name.getEnd(), rest.length > 0 ? `{ ${rest.join(", ")} }` : "_event");
    replace(first.getEnd(), first.getEnd(), `, ${local}`);
    return true;
  };

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && OLD_MODULE.test(statement.moduleSpecifier.text)) {
      const bindings = statement.importClause?.namedBindings;
      if (!bindings || !ts.isNamedImports(bindings) || statement.importClause.name) {
        stops.push("古い取り込み元(purchaseCompleteHookRegistry)を名前つきの import 以外で読んでいる(手で直す)");
        continue;
      }
      for (const element of bindings.elements) {
        if (element.name.text !== OLD_TYPE || element.propertyName) {
          stops.push(`古い取り込み元の ${element.name.text} は新しい形に無い(手で直す。出来事の型は PurchaseCompletedEvent)`);
          continue;
        }
        replace(element.name.getStart(source), element.name.getEnd(), NEW_TYPE);
      }
      replace(statement.moduleSpecifier.getStart(source), statement.moduleSpecifier.getEnd(), `"${NEW_MODULE}"`);
      continue;
    }
    if (!ts.isVariableStatement(statement)) continue;
    if (!statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (nameOf(declaration.name) !== "hook") continue;
      found = true;
      const object = unwrap(declaration.initializer);
      if (!object || !ts.isObjectLiteralExpression(object)) {
        stops.push("export const hook の値がオブジェクトの字面でない(手で直す)");
        continue;
      }
      if (object.properties.some((p) => ts.isSpreadAssignment(p))) {
        stops.push("hook に spread がある(手で直す)");
        continue;
      }
      replace(declaration.name.getStart(source), declaration.name.getEnd(), "item");
      if (declaration.type) renameTypeRefs(declaration.type);
      let node = declaration.initializer;
      while (node && node !== object) {
        if ((ts.isSatisfiesExpression(node) || ts.isAsExpression(node)) && node.type) renameTypeRefs(node.type);
        node = node.expression;
      }
      for (const property of object.properties) {
        const key = nameOf(property.name);
        if (key === "key") {
          let start = property.getStart(source);
          let end = property.getEnd();
          if (text[end] === ",") end += 1;
          const lineStart = text.lastIndexOf("\n", start - 1) + 1;
          if (/^[ \t]*$/.test(text.slice(lineStart, start)) && /^[ \t]*\r?\n/.test(text.slice(end))) {
            start = lineStart;
            end += /^[ \t]*\r?\n/.exec(text.slice(end))[0].length;
          } else {
            end += /^[ \t]*/.exec(text.slice(end))[0].length;
          }
          replace(start, end, "");
        } else if (key === "priority") {
          replace(property.name.getStart(source), property.name.getEnd(), "order");
        } else if (key === "handler") {
          const fn = ts.isMethodDeclaration(property) ? property : ts.isPropertyAssignment(property) ? unwrap(property.initializer) : null;
          if (!fn || !(ts.isMethodDeclaration(fn) || ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) {
            stops.push("handler が関数の字面でない(手で tx: (event, tx) => … に直す)");
            continue;
          }
          if (!rewriteParams(fn)) continue;
          replace(property.name.getStart(source), property.name.getEnd(), "tx");
        } else {
          stops.push(`hook に知らない鍵 ${key ?? "(名前なし)"} がある(手で直す)`);
        }
      }
      const first = object.properties[0];
      const open = object.getStart(source) + 1;
      if (first) {
        const start = first.getStart(source);
        const lineStart = text.lastIndexOf("\n", start - 1) + 1;
        const indent = text.slice(lineStart, start);
        replace(open, open, /^[ \t]*$/.test(indent) && lineStart > open ? `\n${indent}required: false,` : " required: false,");
      } else {
        replace(open, open, " required: false ");
      }
    }
  }
  if (!found && edits.length === 0) return { text, changed: false, stops };
  if (stops.length > 0) return { text, changed: false, stops };
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = text;
  for (const edit of edits) out = out.slice(0, edit.start) + edit.insert + out.slice(edit.end);
  // 古い型の名前が残っていれば止める(注釈の外で使っている)
  if (new RegExp(`\\b${OLD_TYPE}\\b`).test(out)) {
    return { text, changed: false, stops: [`${OLD_TYPE} を注釈・import の外でも使っている(手で直す)`] };
  }
  return { text: out, changed: out !== text, stops };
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

/** 項目のファイル(src の下の plugs/purchaseRequestCompleteHooks/<名前>.ts(x) か <名前>/index.ts(x)、試しは除く) */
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
  console.log(`[complete-hooks] ${apply ? "apply" : "dry-run"}: fork の purchaseRequestCompleteHooks の項目 ${results.length} 本`);
  for (const r of results) {
    if (r.changed) console.log(`  ${apply ? "書いた" : "書く"}: ${r.path}(export const item、required: false)`);
    for (const line of r.stops) console.log(`  止: ${r.path}: ${line}`);
  }
  if (!results.some((r) => r.changed || r.stops.length > 0)) console.log("  することなし(全部 新しい形)");
  if (results.some((r) => r.stops.length > 0)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
