#!/usr/bin/env tsx
// scripts/structure/cron/generate.ts
// vercel.json の crons を src/app/api/cron/<name>/task.ts から生成する（crons 以外のキーと /api/cron/ の外のエントリは保持）
//
// 使い方:
//   pnpm generate cron -- --plan hobby   # Vercel Hobby: 全タスクを 1 日 1 回
//   pnpm generate cron -- --plan pro     # Vercel Pro:   task.ts の schedule どおり
//   pnpm generate cron                   # --plan の無い時は repo.json の vercel.plan(全部のリポに必須、D393)。無ければ直す命令を名指して止まる
//
// 再生成が要るとき: タスクのフォルダが増減したとき（upstream からの merge を含む）・task.ts の schedule や task.override.ts を
// 変えたとき・プランを変えたとき・機能を閉じた / 開いたとき（閉じた機能のタスクは載せない。scripts/structure/cron/discover.ts の closedBy）。忘れると Vercel のビルド前検査（pnpm check cron）で止まる。
// 詳細: src/lib/cron/README.md

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  CRON_PATH_PREFIX,
  CRON_PLANS,
  buildVercelCrons,
  isCronPlan,
  listHobbyDowngradedTasks,
  validateCronSchedules,
} from "@/lib/cron";
import { readVercelPlan } from "@/lib/forkOwnership/node.mjs";
import { loadCronTasks, scheduledCronTasks } from "./discover";

const VERCEL_SCHEMA_URL = "https://openapi.vercel.sh/vercel.json";

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  // --plan <値> だけ。ほかの引数を捨てて書き始めない
  if (args.length > 0 && !(args.length === 2 && args[0] === "--plan")) {
    console.error(`✗ 知らない引数です: ${args.join(" ")}\nUsage: pnpm generate cron [-- --plan <${CRON_PLANS.join("|")}>]`);
    process.exit(2);
  }
  const repoRoot = path.resolve(import.meta.dirname, "../../..");
  const declared = readVercelPlan(repoRoot);
  if (declared.error) {
    console.error(`✗ ${declared.error}`);
    process.exit(1);
  }
  const file = path.join(repoRoot, "vercel.json");
  const flagged: string | undefined = args[1];
  if (flagged !== undefined && !isCronPlan(flagged)) {
    console.error(`Usage: pnpm generate cron [-- --plan <${CRON_PLANS.join("|")}>]`);
    process.exit(1);
  }
  if (flagged === undefined && !declared.plan) {
    console.error(`✗ repo.json に vercel.plan がありません(全部の fork が Vercel にデプロイする)。pnpm workflow repo-json set vercel.plan <${CRON_PLANS.join("|")}> の後に pnpm generate cron`);
    process.exit(1);
  }

  let config: Record<string, unknown> = { $schema: VERCEL_SCHEMA_URL };
  if (existsSync(file)) {
    try {
      config = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`✗ vercel.json を JSON として読めません: ${message}`);
      process.exit(1);
    }
  }

  const allTasks = await loadCronTasks(repoRoot);
  const tasks = scheduledCronTasks(allTasks);
  const scheduleErrors = validateCronSchedules(tasks);
  if (scheduleErrors.length > 0) {
    for (const error of scheduleErrors) console.error(`✗ ${error}`);
    process.exit(1);
  }
  const before = Array.isArray(config.crons) ? config.crons : [];
  // プラン = --plan、無ければ repo.json の vercel.plan(上で無ければ止めた)
  const plan = flagged !== undefined && isCronPlan(flagged) ? flagged : (declared.plan as NonNullable<typeof declared.plan>);
  const crons = buildVercelCrons(tasks, plan);
  // /api/cron/ の外のエントリは fork 独自のものとして残す
  const kept = before.filter(
    (entry: unknown) =>
      typeof (entry as { path?: unknown })?.path === "string" &&
      !(entry as { path: string }).path.startsWith(CRON_PATH_PREFIX),
  );
  config.crons = [...crons, ...kept];

  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);

  console.log(`✓ vercel.json の crons を生成しました（plan: ${plan}、${crons.length} タスク）`);
  for (const entry of crons) {
    console.log(`    ${entry.schedule.padEnd(14)} ${entry.path}`);
  }
  const downgraded = plan === "hobby" ? listHobbyDowngradedTasks(tasks) : [];
  if (downgraded.length > 0) {
    console.warn(
      `  ⚠ Hobby は 1 日 1 回しか動かせないため、次のタスクを 1 日 1 回にしました: ${downgraded.join(", ")}\n` +
        "    本来の頻度で動かすには Vercel Pro にして pnpm generate cron -- --plan pro で再生成する",
    );
  }
  const disabled = allTasks.filter((task) => task.disabled).map((task) => task.name);
  if (disabled.length > 0) {
    console.log(`  task.override.ts で外したタスク（vercel.json に載せない）: ${disabled.join(", ")}`);
  }
  const closed = allTasks.filter((task) => !task.disabled && task.closedBy !== null).map((task) => `${task.name}（${task.closedBy}）`);
  if (closed.length > 0) {
    console.log(`  機能が閉じているタスク（vercel.json に載せない。機能を開いたら再生成する）: ${closed.join(", ")}`);
  }
  if (kept.length > 0) {
    console.log(`  /api/cron/ 以外のエントリ ${kept.length} 件はそのまま残しています`);
  }
  console.log("  CRON_SECRET は .env.production にあれば、次の pnpm live が Vercel の本番に足します(まだ無ければ pnpm ops setup env)");
}

main().catch((error) => {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
