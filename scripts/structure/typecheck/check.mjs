// scripts/structure/typecheck/check.mjs
//
// pnpm check typecheck(段階 build だけ)。pnpm build の中で next build の前に型の検査を 1 本だけ単独で回す(D386)。
// next build の中の型の検査は外している(next.config.core.ts の typescript.ignoreBuildErrors): ビルドの作業の分身と型の検査が
// 重なる所がメモリの山だった。型の誤りがあれば pnpm build はここで止まる(Vercel も pnpm build を回す)。
// 命令は pnpm typecheck と同じ(next typegen && tsc -p tsconfig.typecheck.json): 型の検査の定義は 1 つ、typegen は
// ページ・ルートの型(PageProps・RouteContext)を作るので要る。/sluice の検査は pnpm typecheck を直に回す(段階 ship に乗らない)
// exit = pnpm typecheck の終了コード

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const result = spawnSync("pnpm", ["typecheck"], { cwd: repo, stdio: "inherit", shell: false });
if (result.error) {
  console.error(`型の検査を始められません: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
