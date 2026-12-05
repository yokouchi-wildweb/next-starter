// scripts/operations/setup/lib.envFile.mjs — env のファイルへ 1 つの値を書く手(書き手は 1 つ)
//
// 呼ぶ所: pnpm ops setup env-production(本番のファイルへ書く入口)・pnpm ops vercel env-add の本番(Vercel に足した後に同じ値を書く)。
// 値の受け取り: 標準入力か --value-file=<道>(引数・画面・記録に出さない)。末尾の改行 1 つは外す。
// 書き方: 同じ名の行(コメントでない、export 付きも)を置き換え、無ければ末尾に足す。空白・#・引用符・改行を含む値は引用符で囲む。
// 説明: scripts/operations/setup/README.md

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** 本番の値のファイル(checkout の根) */
export const ENV_PRODUCTION = ".env.production";

/** 受け取った値の末尾の改行 1 つを外す @param {string} s */
export const trimValue = (s) => s.replace(/\r?\n$/, "");

/** 標準入力の全部(端末なら null = 渡されていない) */
export const readStdin = () => {
  if (process.stdin.isTTY) return null;
  try {
    return readFileSync(0, "utf8");
  } catch {
    return null;
  }
};

/**
 * 値を受け取る: valueFile があればそのファイル、無ければ標準入力。→ { value } | { missing: 道 }(ファイルが無い)。value は空もあり得る
 * @param {{ valueFile?: string | null, cwd: string, stdin?: () => string | null }} options
 */
export function readValueInput({ valueFile = null, cwd, stdin = readStdin }) {
  if (valueFile) {
    const file = path.resolve(cwd, valueFile);
    if (!existsSync(file)) return { missing: valueFile };
    return { value: trimValue(readFileSync(file, "utf8")) };
  }
  const s = stdin();
  return { value: s === null ? "" : trimValue(s) };
}

/** env のファイルの 1 行の値(空白・#・引用符・改行を含む値は引用符で囲む。改行は \n) @param {string} value */
export function envValueText(value) {
  if (value.includes("\n")) return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
  if (!/[\s#"'`]/.test(value)) return value;
  return value.includes('"') ? `'${value}'` : `"${value}"`;
}

/**
 * env のファイルに 名前=値 を書く: 同じ名の行(コメントでない、export 付きも)を置き換え、無ければ末尾に足す。ファイルが無ければ作る。
 * → replaced(同じ名の行があった)
 * @param {string} file @param {string} name @param {string} value
 */
export function writeEnvValue(file, name, value) {
  const line = `${name}=${envValueText(value)}`;
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const lines = text === "" ? [] : text.replace(/\n$/, "").split("\n");
  const at = lines.findIndex((l) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(l));
  if (at >= 0) lines[at] = line;
  else lines.push(line);
  writeFileSync(file, `${lines.join("\n")}\n`);
  return at >= 0;
}

// ---- pnpm ops setup env-production ---------------------------------------------------------------

export const ENV_PRODUCTION_USAGE = "pnpm ops setup env-production <名前> [--value-file=<道>](値は標準入力か --value-file。引数に書かない)";

/** env の名の形(英大文字・数字・_、先頭は英大文字) @param {string} v */
export const isEnvName = (v) => /^[A-Z][A-Z0-9_]*$/.test(v);

/** 引数 → { name, valueFile } | null(使い方の誤り。--confirm= は守りの旗なのでここでは読まない) @param {string[]} args */
export function parseEnvProductionArgs(args) {
  const pos = [];
  let valueFile = null;
  for (const a of args) {
    if (a.startsWith("--value-file=")) valueFile = a.slice("--value-file=".length);
    else if (a.startsWith("--confirm=")) continue;
    else if (a.startsWith("-")) return null;
    else pos.push(a);
  }
  if (pos.length !== 1 || !isEnvName(pos[0]) || valueFile === "") return null;
  return { name: pos[0], valueFile };
}

/**
 * 前半: 使い方・値・ファイルを確かめる(何も書かない、許可も読まない)。断る時に許可を使わないよう、守りの前に呼ぶ。
 * → { code, line }(止める)| { prepared: { name, value, file } }
 * @param {string[]} args @param {{ root: string, cwd?: string, stdin?: () => string | null }} options
 */
export function prepareEnvProduction(args, { root, cwd = root, stdin = readStdin }) {
  const parsed = parseEnvProductionArgs(args);
  if (!parsed) return { code: 1, line: `使い方: ${ENV_PRODUCTION_USAGE}` };
  const file = path.join(root, ENV_PRODUCTION);
  if (!existsSync(file)) return { code: 1, line: `env-production: ${ENV_PRODUCTION} がありません(pnpm ops setup env ${ENV_PRODUCTION} で作る)。何も書いていません` };
  const input = readValueInput({ valueFile: parsed.valueFile, cwd, stdin });
  if ("missing" in input) return { code: 1, line: `env-production: --value-file の ${input.missing} がありません。何も書いていません` };
  if (input.value === "") return { code: 1, line: "env-production: 値がありません(標準入力か --value-file=<道> で渡す。引数には書かない)。何も書いていません" };
  if (/[\r\n]/.test(input.value)) return { code: 1, line: "env-production: 値は 1 行(2 行以上は断る)。何も書いていません" };
  return { prepared: { name: parsed.name, value: input.value, file } };
}

/** 後半: 書く(守りが通った後)。値は出さない → 報告の 1 行 @param {{ name: string, value: string, file: string }} prepared */
export function executeEnvProduction({ name, value, file }) {
  const replaced = writeEnvValue(file, name, value);
  return `env-production: ${name} を ${ENV_PRODUCTION} ${replaced ? "で置き換えました" : "に足しました"}(値は表示しない)`;
}
