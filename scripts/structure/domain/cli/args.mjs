// pnpm generate domain の引数の解釈

import { GENERATE_CATEGORIES } from "../spec/categories.mjs";

/**
 * `pnpm generate domain -- Sample` のように書くと pnpm は `--` をそのまま渡すため、
 * 単独の `--` を取り除いて `pnpm generate domain -- Sample` と同じ引数列にする
 */
export function getCliArgs(argv = process.argv) {
  return argv.slice(2).filter((arg) => arg !== "--");
}

const FLAGS = new Set(["--generate", "--all", "--delete", "--unmark", "-i", "--interactive", "--yes", "--dry-run", "--remove-config"]);

/**
 * 値を取るオプション(--only・--confirm・--extra)を除いた引数の誤り(無ければ null)。知らない旗・2 つ目のドメイン名・--all とドメイン名の両方を
 * 黙って捨てると、頼んでいない範囲(全ドメイン)を書く
 * @param {string[]} args
 * @returns {string | null}
 */
export function argsProblem(args) {
  const unknown = args.filter((arg) => arg.startsWith("-") && !FLAGS.has(arg));
  if (unknown.length > 0) return `知らない引数です: ${unknown.join(" ")}`;
  const names = args.filter((arg) => !arg.startsWith("-"));
  if (names.length > 1) return `ドメイン名は 1 つです: ${names.join(" ")}`;
  if (names.length === 1 && args.includes("--all")) return `--all とドメイン名(${names[0]})は一緒に使えません`;
  return null;
}

/**
 * 引数列から `--only <list>`（または `--only=<list>`）を取り出す
 * @param {string[]} args getCliArgs() の結果
 * @returns {{ only: string[] | null, rest: string[] }} only = 指定カテゴリ（未指定は null）、rest = `--only` とその値を除いた引数
 */
export function parseOnlyOption(args) {
  const rest = [];
  let raw = null;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--only") {
      raw = args[i + 1] ?? "";
      i++;
      continue;
    }
    if (arg.startsWith("--only=")) {
      raw = arg.slice("--only=".length);
      continue;
    }
    rest.push(arg);
  }
  if (raw === null) return { only: null, rest };

  const only = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (only.length === 0 || only.some((c) => c.startsWith("--"))) {
    throw new Error(`--only にカテゴリを指定してください（${GENERATE_CATEGORIES.join(", ")}）`);
  }
  const unknown = only.filter((c) => !GENERATE_CATEGORIES.includes(c));
  if (unknown.length > 0) {
    throw new Error(`--only に不明なカテゴリがあります: ${unknown.join(", ")}（使えるもの: ${GENERATE_CATEGORIES.join(", ")}）`);
  }
  return { only, rest };
}

/**
 * 引数列から値を取るオプション `--<name> <value>`（または `--<name>=<value>`）を全部取り出す（何度でも指定できる）
 * @param {string[]} args
 * @param {string} name 例: "confirm"
 * @returns {{ values: string[], rest: string[] }} rest = そのオプションと値を除いた引数
 */
export function takeValueOption(args, name) {
  const values = [];
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === `--${name}`) {
      const value = args[i + 1];
      if (value === undefined || value.startsWith("--")) throw new Error(`--${name} に値を指定してください`);
      values.push(value);
      i++;
    } else if (arg.startsWith(`--${name}=`)) {
      values.push(arg.slice(name.length + 3));
    } else {
      rest.push(arg);
    }
  }
  return { values, rest };
}
