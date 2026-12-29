// scripts/structure/cron/phase-generate.ts — 段階の入口(pnpm generate cron [-- --plan hobby|pro]): vercel.json の crons を task.ts から作り直す(generate.ts)
// プラン(契約)は人が選ぶ: --plan か repo.json の vercel.plan(pnpm workflow repo-json set vercel.plan <hobby|pro>、全部のリポに必須、D393)。
// どちらも無ければ generate.ts が直す命令を名指して止まる(飛ばさない。pnpm generate の全部の対象を回す時・/flux の区間の作り直しも)
void import("./generate");
