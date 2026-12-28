// scripts/operations/vercel/env-add.ts — pnpm ops vercel env-add <名前>... <production|preview|development> [--value-file=<道>](値は標準入力か --value-file)
// 名前は 1 つ以上(2 つ以上は NAME=値 の行)。1 回の実行 = 守り 1 回 = 本番の許可 1 回分(1 つのサービスの鍵を全部 1 回で、D53)
// 書く動作: 前半(lib.vercel.mjs prepareVercel: 使い方・値・前提)→ 共通の守り guardDeploy → vercel。
// 向き先が本番の時だけ守りが確かめる(端末は production と打つ・非対話は種類 env_production の方針と evp の許可、許可を消す。D412・D420)。本体と説明: lib.vercel.mjs・README.md

import { guardDeploy } from "../../runner/guard";
import { executeVercel, prepareVercel } from "./lib.vercel.mjs";

async function main(): Promise<number> {
  const r = await prepareVercel("env-add", process.argv.slice(2));
  const { prepared } = r;
  if (!prepared) return r.code ?? 1;
  guardDeploy("pnpm ops vercel env-add(Vercel の env を足す)", prepared.production, "env_production");
  return executeVercel(prepared);
}

void main().then((code) => {
  process.exitCode = code;
});
