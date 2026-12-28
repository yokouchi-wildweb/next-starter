// scripts/operations/setup/env-production.ts — pnpm ops setup env-production <名前>... [--value-file=<道>](値は標準入力か --value-file)
// 本番の env のファイル(.env.production)に値を書く入口(名前 1 つ = 中身がそのまま値、2 つ以上 = NAME=値 の行。1 回の実行 = 守り 1 回 = 許可 1 回分) = 危険な種類 env_production の上流の入口(agent.entries.env_production の既定)。
// 順: 前半(lib.envFile.mjs prepareEnvProduction: 使い方・ファイル・値。断る時は許可を使わない)→ 共通の守り guardDeploy(種類 env_production:
//   端末の人は production と打つ・非対話は agent.env_production manual + 人の /allow evp の 1 回分の許可、許可を消す。off・許可なしは止める)→ 書く。
// 値は前半で読む: 端末の人の確認は守りが聞くので、値の標準入力と取り合わない(pnpm ops vercel env-add と同じ順)。値は出さない。
// 終了コード: 0 = 書いた / 1 = 使い方の誤り・ファイルや値が無い・守りが止めた。説明: scripts/operations/setup/README.md

import path from "node:path";

import { guardDeploy } from "../../runner/guard";
import { executeEnvProduction, prepareEnvProduction } from "./lib.envFile.mjs";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
// --value-file の相対の道は打った所から(pnpm は根で動かすので INIT_CWD)
const invokedIn = process.env.INIT_CWD ?? process.cwd();

function main(): number {
  const r = prepareEnvProduction(process.argv.slice(2), { root: repoRoot, cwd: invokedIn });
  if (!("prepared" in r) || !r.prepared) {
    console.error(r.line);
    return r.code ?? 1;
  }
  guardDeploy("pnpm ops setup env-production(本番の env のファイルに書く)", true, "env_production");
  console.log(executeEnvProduction(r.prepared));
  return 0;
}

process.exitCode = main();
