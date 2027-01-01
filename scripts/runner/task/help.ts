// scripts/runner/task/help.ts
// pnpm task [<名前>] --help: 使い方だけを出して終わる。run.ts の最初の import に置く(./env より先): env ファイルも DB もタスクの本体も読まない。
// 名前のタスクのファイル(定期タスク task.ts・ドメインのタスク・移行)があればその先頭のコメント、無ければランナー run.ts の先頭のコメント。
// 数える所は共通(../usage.mjs): 最初の `--` の前か直後。それより後ろの引数はタスクの物なので見ない。

import { existsSync } from "node:fs";
import path from "node:path";

import { helpAsked, isHelp, usageOf } from "../usage.mjs";
import { scanTasks } from "./scan.mjs";

const RUNNER = path.join(import.meta.dirname, "run.ts");

/** 使い方を求める引数ならその文、違えば null(argv = process.argv.slice(2)) */
export function taskHelp(argv: readonly string[], repoRoot: string): string | null {
  const args = argv[0] === "--" && !isHelp(argv[1]) ? argv.slice(1) : argv;
  const name = args[0] && !args[0].startsWith("-") ? args[0] : null;
  if (!helpAsked(name === null ? args : args.slice(1))) return null;
  if (name === null) return usageOf(RUNNER);
  const cron = /^[a-z0-9-]+$/.test(name) ? `src/app/api/cron/${name}/task.ts` : null;
  const file = cron !== null && existsSync(path.join(repoRoot, cron)) ? cron : (scanTasks(repoRoot).tasks as { name: string; file: string }[]).find((task) => task.name === name)?.file;
  return file === undefined ? usageOf(RUNNER) : `pnpm task ${name} [-- <引数>](${file})\n\n${usageOf(path.join(repoRoot, file))}`;
}

// テストは関数だけを読む: 終えるのは pnpm task の入口から読まれた時だけ
if (process.argv[1] && path.resolve(process.argv[1]) === RUNNER) {
  const text = taskHelp(process.argv.slice(2), path.resolve(import.meta.dirname, "../../.."));
  if (text !== null) {
    console.log(text);
    process.exit(0);
  }
}
