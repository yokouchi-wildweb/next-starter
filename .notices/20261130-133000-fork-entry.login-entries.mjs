#!/usr/bin/env node
// .notices/20261130-133000-fork-entry.login-entries.mjs
// 認証の設定の上書き src/config/domains/auth.config.ts を、ログインの入口の並び loginEntries へ移し、退役する oauthFlow を消す(区切り fork-entry)。
// 使い方(fork のリポのルートで): node .notices/20261130-133000-fork-entry.login-entries.mjs [--apply]
//   既定は dry-run(書き換えの後の形と止めた理由を出すだけ)。--apply で書く。何度走らせても同じ結果
// 書き換え:
// - thirdPartyProviders: { google: true, … } → loginEntries: [true の名前の後継の提供元の項目の名前を google, x の順で]
//   (Firebase の OAuth の入口は退役した: google → 項目 google、twitter → 項目 x。yahoo・facebook は後継の項目が無い(D93)ので落とし、
//   落とした名前を出す)。書く名前が 1 つも無ければ鍵ごと消す(上流の既定 [] = 使えるログインの組の全部)。
//   loginEntries が既にあれば thirdPartyProviders を消すだけ
// - oauthFlow を消す: export type Extra の oauthFlow の行と、値の oauthFlow の鍵(小窓の方式は退役、画面を移す方式だけ、D64 (1))。
//   Extra が空になれば Record<never, never>
// 止める(ファイルを書き換えずに理由を出す。手で直す): export default がオブジェクトの字面でない / spread があって thirdPartyProviders・oauthFlow を読めない /
//   thirdPartyProviders の値がオブジェクトの字面でない・中の値が true / false の字面でない / Extra が型の字面でない(交差など)で oauthFlow を含みうる
// 他の行・コメント・並びはそのまま(TypeScript の構文木で場所を決め、その範囲だけを書き換える)
// fork の手順: 上流のこの区切りを /flux で取り込む → このコマンドを dry-run → 出た形を見て --apply → 画面の確かめ(入口の並び)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

export const TARGET = "src/config/domains/auth.config.ts";

/** thirdPartyProviders の鍵 → 後継の提供元の項目の名前(loginEntries に書く順)。null = 後継の項目が無い(落とす、D93) */
const SUCCESSORS = [
  ["google", "google"],
  ["twitter", "x"],
  ["yahoo", null],
  ["facebook", null],
];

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
        if (/thirdPartyProviders|oauthFlow/.test(statement.getText(source))) stops.push("export default がオブジェクトの字面でない(thirdPartyProviders を手で loginEntries へ移し、oauthFlow を手で消す)");
        continue;
      }
      const props = object.properties;
      const propNamed = (name) =>
        props.find((p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && nameOf(p.name) === name);
      const third = propNamed("thirdPartyProviders");
      const flow = propNamed("oauthFlow");
      if (props.some((p) => ts.isSpreadAssignment(p)) && !third && !flow && /thirdPartyProviders|oauthFlow/.test(object.getText(source))) {
        stops.push("export default に spread があり thirdPartyProviders・oauthFlow を読めない(手で直す)");
      }
      if (flow) {
        edits.push({ ...removalSpan(text, flow, source), replacement: "" });
        done.push("oauthFlow を消した(小窓の方式は退役、D64 (1))");
      }
      if (third) {
        const hasLoginEntries = Boolean(propNamed("loginEntries"));
        const value = ts.isPropertyAssignment(third) ? third.initializer : null;
        if (!value || !ts.isObjectLiteralExpression(value)) {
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
        const names = SUCCESSORS.filter(([key, successor]) => successor && enabled.has(key)).map(([, successor]) => successor);
        const dropped = SUCCESSORS.filter(([key, successor]) => !successor && enabled.has(key)).map(([key]) => key);
        if (dropped.length > 0) {
          done.push(`thirdPartyProviders の ${dropped.join("・")} は後継の提供元の項目が無いので落とした(Firebase の OAuth の入口は退役、D93)`);
        }
        if (hasLoginEntries || names.length === 0) {
          edits.push({ ...removalSpan(text, third, source), replacement: "" });
          done.push(hasLoginEntries ? "thirdPartyProviders を消した(loginEntries が既にある)" : "thirdPartyProviders を消した(書く後継の項目なし = 既定の [])");
        } else {
          const replacement = `loginEntries: [${names.map((n) => JSON.stringify(n)).join(", ")}]`;
          edits.push({ start: third.getStart(source), end: third.getEnd(), replacement });
          done.push(`thirdPartyProviders → ${replacement}(後継の提供元の項目。鍵・秘密は env)`);
        }
      }
    }

    // export type Extra = { oauthFlow: …; … }
    if (ts.isTypeAliasDeclaration(statement) && statement.name.text === "Extra") {
      const type = statement.type;
      if (!ts.isTypeLiteralNode(type)) {
        if (/oauthFlow/.test(type.getText(source))) stops.push("Extra が型の字面でない(交差など)。oauthFlow を手で消す(退役、D64 (1))");
        continue;
      }
      const member = type.members.find((m) => nameOf(m.name) === "oauthFlow");
      if (!member) continue;
      if (type.members.length === 1) {
        edits.push({ start: type.getStart(source), end: type.getEnd(), replacement: "Record<never, never>" });
      } else {
        edits.push({ ...removalSpan(text, member, source), replacement: "" });
      }
      done.push("Extra の oauthFlow を消した(退役、D64 (1))");
    }
  }

  // 1 つでも止めたら何も書かない(半分だけ移した形を残さない)
  let next = text;
  for (const edit of stops.length > 0 ? [] : edits.sort((a, b) => b.start - a.start)) {
    next = next.slice(0, edit.start) + edit.replacement + next.slice(edit.end);
  }
  return { text: next, changed: next !== text, stops, done: stops.length > 0 ? [] : done };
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
