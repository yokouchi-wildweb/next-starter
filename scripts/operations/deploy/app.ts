// scripts/operations/deploy/app.ts
//
// アプリだけのデプロイ (pnpm live = pnpm live:app)。Vercel に出す。ルームサーバーには触れない
// (ルームサーバーも = pnpm live:all、ルームサーバーだけ = pnpm live:room)。
//
// 事前検査: pnpm check cron（食い違えばデプロイせず止まる）
// 引数はそのまま vercel CLI へ渡す。無指定なら --prod。
//   pnpm live                          # vercel --prod
//   pnpm live -- --target=preview      # プレビュー(vercel CLI に --preview は無い)
// ※ ルームサーバーのプロトコルを変えた変更は pnpm live:all で出す(Worker → アプリの順で揃える)
// 本番なら今セーフポイントの上かを 1 行出す(止めない、D317。scripts/runner/guard/README.md)
// 本番の公開 URL がどこにも決まっていなければ、確認の前に止める(checkPublicUrl、D56)
// 本番なら出す前に .env.production の鍵で Vercel の本番に無い名を足す(syncEnv、D462)

import { guardDeploy } from "../../runner/guard";
import { argsOf, checkCron, checkPublicUrl, deployApp, isProductionVercel, reportSafePoint, syncEnv } from "./lib";

console.log("=== live:app (app) ===\n");
const production = isProductionVercel(argsOf(process.argv.slice(2)).filter((a) => !a.startsWith("--confirm=")));
checkPublicUrl(production);
// 本番に出すなら確認(非対話は方針と人の 1 回分の許可 dep)。何かを打つ前に止める
guardDeploy("pnpm live(アプリを本番に出す)", production);
reportSafePoint(production);
checkCron();
if (production) syncEnv();
deployApp(argsOf(process.argv.slice(2)));
console.log("\n✓ デプロイ完了 (app)");
