#!/usr/bin/env node
// .notices/20261130-133000-fork-entry.login-entries.mjs
// 認証の設定の上書き src/config/domains/auth.config.ts を、ログインの入口の並び loginEntries と本体の鍵 oauthFlow へ移す(区切り fork-entry)。
// 使い方(fork のリポのルートで): node .notices/20261130-133000-fork-entry.login-entries.mjs [--apply]
//   既定は dry-run(書き換えの後の形と止めた理由を出すだけ)。--apply で書く。何度走らせても同じ結果
// 書き換え:
// - thirdPartyProviders: { google: true, … } → loginEntries: [true の名前を google, yahoo, facebook, twitter の順で]
//   (true が 1 つも無ければ鍵ごと消す = 上流の既定 [] と同じ)。loginEntries が既にあれば thirdPartyProviders を消すだけ
// - export type Extra の oauthFlow の行を消す(本体の鍵になった。値の oauthFlow: "redirect" | "popup" はそのまま本体の鍵として効く)。
//   Extra が空になれば Record<never, never>
// 止める(書き換えずに理由を出す。手で直す): thirdPartyProviders の値がオブジェクトの字面でない・中の値が true / false の字面でない・
//   spread を含む / Extra が型の字面でない(交差など)で oauthFlow を含みうる
// 他の行・コメント・並びはそのまま(TypeScript の構文木で場所を決め、その範囲だけを書き換える)
// fork の手順: 上流のこの区切りを /flux で取り込む → このコマンドを dry-run → 出た形を見て --apply → 画面の確かめ(入口の並び)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

export const TARGET = "src/config/domains/auth.config.ts";

/** thirdPartyProviders の鍵の並び(loginEntries に書く順) */
const PROVIDER_ORDER = ["google", "yahoo", "facebook", "twitter"];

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
        if (/thirdPartyProviders/.test(statement.getText(source))) stops.push("export default がオブジェクトの字面でない(thirdPartyProviders を手で移す)");
        continue;
      }
      const props = object.properties;
      const third = props.find((p) => ts.isPropertyAssignment(p) && nameOf(p.name) === "thirdPartyProviders");
      if (props.some((p) => ts.isSpreadAssignment(p)) && !third) {
        if (/thirdPartyProviders/.test(object.getText(source))) stops.push("export default に spread があり thirdPartyProviders を読めない(手で移す)");
      }
      if (!third) continue;
      const hasLoginEntries = props.some((p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && nameOf(p.name) === "loginEntries");
      const value = third.initializer;
      if (!ts.isObjectLiteralExpression(value)) {
        stops.push("thirdPartyProviders の値がオブジェクトの字面でない(手で loginEntries へ移す)");
        continue;
      }
      const enabled = new Set();
      let readable = true;
      for (const p of value.properties) {
        const key = ts.isPropertyAssignment(p) ? nameOf(p.name) : null;
        if (!key || (p.initializer.kind !== ts.SyntaxKind.TrueKeyword && p.initializer.kind !== ts.SyntaxKind.FalseKeyword)) {
          readable = false;
          break;
        }
        if (p.initializer.kind === ts.SyntaxKind.TrueKeyword) enabled.add(key);
      }
      if (!readable) {
        stops.push("thirdPartyProviders の中に true / false の字面でない値か spread がある(手で loginEntries へ移す)");
        continue;
      }
      const names = PROVIDER_ORDER.filter((key) => enabled.has(key));
      if (hasLoginEntries || names.length === 0) {
        edits.push({ ...removalSpan(text, third, source), replacement: "" });
        done.push(hasLoginEntries ? "thirdPartyProviders を消した(loginEntries が既にある)" : "thirdPartyProviders を消した(有効な提供元なし = 既定の [])");
      } else {
        const replacement = `loginEntries: [${names.map((n) => JSON.stringify(n)).join(", ")}]`;
        edits.push({ start: third.getStart(source), end: third.getEnd(), replacement });
        done.push(`thirdPartyProviders → ${replacement}`);
      }
    }

    // export type Extra = { oauthFlow: …; … }
    if (ts.isTypeAliasDeclaration(statement) && statement.name.text === "Extra") {
      const type = statement.type;
      if (!ts.isTypeLiteralNode(type)) {
        if (/oauthFlow/.test(type.getText(source))) stops.push("Extra が型の字面でない(交差など)。oauthFlow を手で消す(本体の鍵になった)");
        continue;
      }
      const member = type.members.find((m) => nameOf(m.name) === "oauthFlow");
      if (!member) continue;
      if (type.members.length === 1) {
        edits.push({ start: type.getStart(source), end: type.getEnd(), replacement: "Record<never, never>" });
      } else {
        edits.push({ ...removalSpan(text, member, source), replacement: "" });
      }
      done.push("Extra の oauthFlow を消した(本体の鍵 oauthFlow になった)");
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
