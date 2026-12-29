// scripts/structure/cron/phase-check.ts — 段階の入口(pnpm check cron): vercel.json の crons が task.ts からの生成結果と一致するか
// build の段階(PHASE=build)では --vercel-build を付ける(Vercel 上のビルドの時だけ検査する、今の build と同じ)。
// それ以外の段階(ship・deploy・名前指定)はいつも検査する(vercel.json と repo.json の vercel.plan は全部のリポに必須、D393。無ければ止まる)。
// generate の入口は phase-generate.ts(契約のプラン = --plan か repo.json の vercel.plan)

if (process.env.PHASE === "build") {
  process.argv.splice(2, 0, "--vercel-build");
  void import("./check");
} else {
  void import("./check");
}
