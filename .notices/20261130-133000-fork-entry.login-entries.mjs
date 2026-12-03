#!/usr/bin/env node
// .notices/20261130-133000-fork-entry.login-entries.mjs
// 認証の設定の上書き src/config/domains/auth.config.ts から、退役する thirdPartyProviders と oauthFlow を消す(区切り fork-entry)。
// 使い方(fork のリポのルートで): node .notices/20261130-133000-fork-entry.login-entries.mjs [--apply]
//   既定は dry-run(書き換えの後の形と止めた理由を出すだけ)。--apply で書く。何度走らせても同じ結果
// 書き換え:
// - thirdPartyProviders を値ごと消す(Firebase の OAuth の入口の名前は loginEntries に書かない: 計画書 02 の区切り connections で退役し、
//   Google 等の入口はその区切りの提供元の項目で戻る)。loginEntries が既にあれば(loginMethods の項目の名前)そのまま残す
// - oauthFlow を消す: export type Extra の oauthFlow の行と、値の oauthFlow の鍵(小窓の方式も区切り connections で退役。それまでは既定の redirect)。
//   Extra が空になれば Record<never, never>
// 止める(書き換えずに理由を出す。手で直す): export default がオブジェクトの字面でない / spread があって thirdPartyProviders・oauthFlow を読めない /
//   Extra が型の字面でない(交差など)で oauthFlow を含みうる
// 他の行・コメント・並びはそのまま(TypeScript の構文木で場所を決め、その範囲だけを書き換える)
// fork の手順: 上流のこの区切りを /flux で取り込む → このコマンドを dry-run → 出た形を見て --apply → 画面の確かめ(入口の並び)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

export const TARGET = "src/config/domains/auth.config.ts";

/** 消す鍵(export default の中) */
const RETIRED_KEYS = ["thirdPartyProviders", "oauthFlow"];

const nameOf = (node) => (node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : null);

function unwrap(expression) {
  let node = expression;
  while (node && (ts.isSatisfiesExpression(node) || ts.isAsExpression(node) || ts.isParenthesizedExpression(node))) {
    node = node.expression;
  }
  return node;
}

/**
 * 消す範囲: 要素と後ろの区切り(, か ;)。要素が行に 1 つだけなら行ごと(頭の空白と行末の改行も)。
 * 前の行のコメントは残す(何のコメントか分からないので消さない)
 */
function removalSpan(text, node, source) {
  let start = node.getStart(source);
  let end = node.getEnd();
  const after = text.slice(end).match(/^[ \t]*[,;]?/);
  end += after[0].length;
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const lineEndMatch = text.slice(end).match(/^[ \t]*(\r?\n|$)/);
  if (text.slice(lineStart, start).trim() === "" && lineEndMatch) {
    start = lineStart;
    end += lineEndMatch[0].length;
  } else if (after[0].endsWith(",")) {
    // 行の中の要素(`{ a: 1, b: 2 }` の a): 区切りの後の空白も消す
    end += text.slice(end).match(/^[ \t]*/)[0].length;
  }
  return { start, end };
}

/** 書き換えの後の字面と、止めた理由・したこと */
export function transformSource(text) {
  const source = ts.createSourceFile(TARGET, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits = [];
  const stops = [];
  const done = [];

  for (const statement of source.statements) {
    // export default { … } satisfies AuthOverride<Extra>
    if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      const object = unwrap(statement.expression);
      if (!object || !ts.isObjectLiteralExpression(object)) {
        if (/thirdPartyProviders|oauthFlow/.test(statement.getText(source))) stops.push("export default がオブジェクトの字面でない(thirdPartyProviders・oauthFlow を手で消す)");
        continue;
      }
      const props = object.properties;
      const retired = props.filter(
        (p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && RETIRED_KEYS.includes(nameOf(p.name)),
      );
      if (props.some((p) => ts.isSpreadAssignment(p)) && retired.length === 0 && /thirdPartyProviders|oauthFlow/.test(object.getText(source))) {
        stops.push("export default に spread があり thirdPartyProviders・oauthFlow を読めない(手で消す)");
      }
      for (const prop of retired) {
        edits.push({ ...removalSpan(text, prop, source), replacement: "" });
        done.push(`${nameOf(prop.name)} を消した(区切り connections で退役)`);
      }
    }

    // export type Extra = { oauthFlow: …; … }
    if (ts.isTypeAliasDeclaration(statement) && statement.name.text === "Extra") {
      const type = statement.type;
      if (!ts.isTypeLiteralNode(type)) {
        if (/oauthFlow/.test(type.getText(source))) stops.push("Extra が型の字面でない(交差など)。oauthFlow を手で消す(区切り connections で退役)");
        continue;
      }
      const member = type.members.find((m) => nameOf(m.name) === "oauthFlow");
      if (!member) continue;
      if (type.members.length === 1) {
        edits.push({ start: type.getStart(source), end: type.getEnd(), replacement: "Record<never, never>" });
      } else {
        edits.push({ ...removalSpan(text, member, source), replacement: "" });
      }
      done.push("Extra の oauthFlow を消した(区切り connections で退役)");
    }
  }

  let next = text;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    next = next.slice(0, edit.start) + edit.replacement + next.slice(edit.end);
  }
  return { text: next, changed: next !== text, stops, done };
}

/** リポのルートで走らせる(apply = 書く) */
export function run(root, { apply = false } = {}) {
  const path = join(root, TARGET);
  if (!existsSync(path)) return { path: TARGET, missing: true, changed: false, stops: [], done: [] };
  const before = readFileSync(path, "utf8");
  const result = transformSource(before);
  if (apply && result.changed) writeFileSync(path, result.text);
  return { path: TARGET, missing: false, ...result };
}

function main() {
  const apply = process.argv.slice(2).includes("--apply");
  const result = run(process.cwd(), { apply });
  console.log(`[login-entries] ${apply ? "apply" : "dry-run"}: ${result.path}`);
  if (result.missing) {
    console.log("  ファイルが無い(上流の既定のまま。することなし)");
    return;
  }
  for (const line of result.done) console.log(`  済: ${line}`);
  for (const line of result.stops) console.log(`  止: ${line}`);
  if (!result.changed && result.stops.length === 0) console.log("  することなし(移し済み)");
  if (!apply && result.changed) console.log(`\n--- 書き換えの後 ---\n${result.text}`);
  if (result.stops.length > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
