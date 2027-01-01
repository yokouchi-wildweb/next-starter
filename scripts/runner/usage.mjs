// scripts/runner/usage.mjs — `--help` / `-h` の共通の守り: 入口を起動せず、入口のファイルの先頭のコメントを使い方として出す
// 使う側: phases/run.mjs(pnpm check / generate)・entries/run.mjs(pnpm workflow / ops)・guard/index.ts(package.json が直に起動する
//   db:push・live 系)・task/help.ts(pnpm task)・structure/forge/run.mjs。使い方の文は先頭のコメントの 1 か所だけ(ここにも表にも写さない)。
// 数える所: 最初の `--` より前、か最初の `--` が先頭でその直後。後ろの `--` の先(走らせる命令・打つ文)は入口の物なので見ない。
import { readFileSync } from "node:fs";

/** @param {string | undefined} arg */
export const isHelp = (arg) => arg === "--help" || arg === "-h";

/**
 * 入口への引数が使い方を求めているか
 * @param {readonly string[]} args 対象・動作・タスク名を除いた、入口への引数
 */
export function helpAsked(args) {
  const sep = args.indexOf("--");
  return (sep < 0 ? args : args.slice(0, sep)).some(isHelp) || (sep === 0 && isHelp(args[1]));
}

/**
 * 本文の先頭のコメント(#! の行は飛ばす。`//` の続き か ブロックのコメント 1 つ)。無ければ null
 * @param {string} text
 * @returns {string | null}
 */
export function headComment(text) {
  const lines = text.split(/\r?\n/);
  let i = lines[0].startsWith("#!") ? 1 : 0;
  while (i < lines.length && lines[i].trim() === "") i += 1;
  const out = [];
  if (lines[i]?.startsWith("//")) {
    for (; i < lines.length && lines[i].startsWith("//"); i += 1) out.push(lines[i].replace(/^\/\/ ?/, ""));
  } else if (lines[i]?.startsWith("/*")) {
    for (; i < lines.length; i += 1) {
      const end = lines[i].indexOf("*/");
      const body = end < 0 ? lines[i] : lines[i].slice(0, end);
      out.push(body.replace(/^\/\*+ ?/, "").replace(/^\s*\* ?/, ""));
      if (end >= 0) break;
    }
  }
  const comment = out.join("\n").trim();
  return comment === "" ? null : comment;
}

/**
 * 入口の使い方(先頭のコメント。無ければファイルを名指す 1 行)
 * @param {string} file
 * @returns {string}
 */
export function usageOf(file) {
  return headComment(readFileSync(file, "utf8")) ?? `${file}: 先頭に使い方のコメントがありません`;
}
