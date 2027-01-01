#!/usr/bin/env tsx
// scripts/runner/task/run.ts
// 運用タスクを CLI から実行するための統合ランナー
// 定期実行（cron）タスクと、バックフィル・データ移行などのワンショットタスクの両方を扱う。
//
// 使い方:
//   pnpm task <task-name>
//   pnpm task expire-pending-purchases      # 定期タスク（平らな名前）
//   pnpm task wallet:lots-init -- --all      # ドメインのタスク・移行（<ドメイン>:<名前>）
//   pnpm task [<task-name>] --help  # 使い方だけ(何も走らせず、env も読まない。./help.ts)
//   pnpm task --list            # 登録済みタスク一覧
//   pnpm task --due             # 今の分（UTC）に schedule が一致する定期タスクを順に実行
//
// Vercel 以外のホスティング（Docker / AWS / オンプレ）では、
// 各社スケジューラ（EventBridge / Kubernetes CronJob / 自前 cron）から
// `pnpm task --due` を毎分 1 本だけ叩く（各タスクの schedule は CLI が判定する）。
//
// 定期タスクは src/app/api/cron/<name>/task.ts を走査して読み込む（ここには書かない。API ルートと同じ定義を使う）。
// 機能が閉じた定期タスク（住所 /api/cron/<name> を規則が閉じている。scripts/structure/cron/discover.ts の closedBy）は、--due でも名前指定でも飛ばす。
// メンテナンスの期間(点 cronMaintenance の項目、上流は setting。route の src/wiring/cronRoute.ts と同じ読み方)は、--due は route と同じ skipsForMaintenance で飛ばす(通常の段は task.ts で maintenance: "pass" | "always"、厳しい段は "always" だけ走る)。名前指定は運用者の意図なので走らせる。
// どの本体も書き込みの凍結の範囲で走る(runInFreeze、D61 (2)): 厳しい段では本体の書き込みが write_frozen で止まり、通るのは "always" の定期タスクと
// 自分で許しを開く段を下ろす命令(setting:maintenance-unlock)だけ。task_runs の記録は範囲の外で書く。
// ワンショット・任意タスクはドメインの src/domains/<ドメイン>/scripts/tasks/<名前>.ts、1 回きりの移行は scripts/migrations/<名前>.ts を走査する
// （名前 = <ドメイン>:<名前>、src/lib/task/README.md）。
//
// 名指しの実行(ドメインのタスク・移行・定期タスク)は毎回 task_runs に記録し、止める鍵・結果不明・dry-run を効かせる（execute.ts、
// src/lib/task/README.md「実行の記録」）。--due（毎分の自動の回し）は記録しない。記録の行が書けなければ走らせない。
// --dry-run は試し走りを宣言した作業(dryRun: true)だけ。宣言の無い作業・定期タスクは DB に触る前に止める(exit 2、記録なし)。
//
// package.json の task スクリプトは scripts/runner/preload/serverOnly.mjs を preload する
// （タスクが `import "server-only"` を持つ server コードに届くため。テストと同じ理由）。

// --help は env より先(./help.ts: 使い方を出して終わる)
import "./help";
// env ファイルを最初に読む(./env.ts: 後ろの import が @/lib/drizzle を読む前に DATABASE_URL を入れる)
import "./env";

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { type CronMaintenanceDeclaration, type CronMaintenanceLevel, matchesCronExpression, skipsForMaintenance } from "@/lib/cron";
import { type LoadedCronTask, loadCronTasks } from "../../structure/cron/discover";
import { assertNoCronOverlap, listOneShotTasks, loadOneShotTask, type OneShotTaskFile } from "./discover";
import { type ExecuteOutcome, dryRunRefusal, executeTask, isDryRun } from "./execute";
import { invocationOf } from "./invocation";
import { asSystem, requireDatabase } from "./prepare";
import { collectRunMeta } from "./record";
import { writeJournalDraft } from "./journal";
import { dbTaskRunStore, localMigrationKey, migrationKey, resolveByHand } from "./store";

type TaskFn = () => Promise<Record<string, unknown>>;

/** 名指しで打てる物: ドメインのタスク・移行(実行の記録あり)と定期タスク(名指しなら記録あり、--due は記録なし) */
type NamedTask = { kind: "oneShot"; file: OneShotTaskFile } | { kind: "cron"; task: LoadedCronTask };

function buildNamedTasks(cronTasks: LoadedCronTask[], oneShotTasks: OneShotTaskFile[]): Map<string, NamedTask> {
  assertNoCronOverlap(oneShotTasks, cronTasks.map((task) => task.name));
  const named = new Map<string, NamedTask>();
  for (const task of cronTasks) named.set(task.name, { kind: "cron", task });
  for (const file of oneShotTasks) named.set(file.name, { kind: "oneShot", file });
  return named;
}

function log(level: "info" | "error", payload: Record<string, unknown>) {
  const line = JSON.stringify({ level, scope: "task-cli", ...payload });
  if (level === "info") console.log(line);
  else console.error(line);
}

function printList(cronTasks: LoadedCronTask[], oneShotTasks: OneShotTaskFile[]) {
  console.log("Scheduled tasks (src/app/api/cron/*/task.ts):");
  for (const task of cronTasks) {
    const state = task.disabled
      ? " [off: task.override.ts]"
      : task.closedBy !== null
        ? ` [closed: ${task.closedBy}]`
        : task.enabled && !task.enabled()
          ? " [disabled]"
          : "";
    const overridden = task.overridden && !task.disabled ? " (task.override.ts)" : "";
    console.log(`  - ${task.name} [${task.schedule}]${overridden}${state}: ${task.description}`);
  }
  console.log("\nDomain tasks (src/domains/<domain>/scripts/tasks/<name>.ts):");
  for (const { name } of oneShotTasks.filter((task) => task.kind === "task")) {
    console.log(`  - ${name}`);
  }
  console.log("\nMigrations, one-off (src/domains/<domain>/scripts/migrations/<name>.ts, uncommitted <name>.local.ts):");
  for (const { name, local } of oneShotTasks.filter((task) => task.kind === "migration")) {
    console.log(`  - ${name} [migration${local ? ", local" : ""}]`);
  }
}

// 今のメンテナンスの段(期間の外は null)。route(src/wiring/cronRoute.ts)と同じく点 cronMaintenance の項目(0〜1 個、閉じたドメインの項目は gate.plugs が外す)に聞き、
// 項目が無ければ期間なし。1 回の pnpm task で 1 回だけ読む(src/wiring と門番は道具から import() で読む: lint scripts-no-static-wiring)
let maintenanceLevel: Promise<CronMaintenanceLevel | null> | undefined;
function activeMaintenanceLevel(): Promise<CronMaintenanceLevel | null> {
  maintenanceLevel ??= (async () => {
    const [{ cronMaintenance }, { gate }] = await Promise.all([import("@/wiring/cron"), import("@/featureGate/node")]);
    const plug = gate.plugs(cronMaintenance)[0]?.plug;
    return plug ? await plug.deps.activeLevel() : null;
  })();
  return maintenanceLevel;
}

/**
 * タスクの本体を書き込みの凍結の範囲で走らせる(D61 (2))。段は呼び手が 1 回読んで渡す。
 * 厳しい段: 本体の db の書き込みは WriteFrozenError(write_frozen)。凍結を抜けるのは、定期タスクの maintenance: "always"(「いつも通す」経路、cron の口と同じ)と、
 * 本体が自分で開く許し(段を下ろす命令 setting:maintenance-unlock の allowFrozenWrites("manual-unlock"))だけ。
 * 実行の記録(task_runs)の書き込みはこの範囲の外(executeTask が本体の前後で書く)。入口の合図の範囲もここで敷く
 */
async function runInFreeze(level: CronMaintenanceLevel | null, declaration: CronMaintenanceDeclaration | undefined, task: TaskFn): Promise<Record<string, unknown>> {
  const { allowFrozenWrites, runWithEntryKicks, runWithWriteFreeze } = await import("@/lib/drizzle");
  const strict = level === "strict";
  // 入口の合図(D252): 本体の中で積んだ合図(tx の道の送信・送り箱の行)を本体の後に出す(要求の外なので合図はその場で走る)
  return runWithEntryKicks(() =>
    runWithWriteFreeze({ strict }, () => (strict && declaration === "always" ? allowFrozenWrites("always-route", task) : task())),
  );
}

async function runTask(name: string, task: TaskFn): Promise<boolean> {
  const startedAt = Date.now();
  try {
    const result = await task();
    log("info", { task: name, ok: true, durationMs: Date.now() - startedAt, ...result });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log("error", { task: name, ok: false, durationMs: Date.now() - startedAt, error: message });
    return false;
  }
}

/**
 * 今の分（UTC）に schedule が一致する定期タスクを順に実行する（Vercel 以外のスケジューラから毎分呼ぶ）。
 * 1 つ失敗しても残りは実行し、最後に exit 1 で失敗を知らせる。
 */
async function runDue(cronTasks: LoadedCronTask[]) {
  const now = new Date();
  let failed = 0;
  for (const task of cronTasks) {
    if (task.disabled || !matchesCronExpression(task.schedule, now)) continue;
    if (task.closedBy !== null) {
      log("info", { task: task.name, ok: true, skipped: true, reason: "closed", rule: task.closedBy });
      continue;
    }
    if (task.enabled && !task.enabled()) {
      log("info", { task: task.name, ok: true, skipped: true, reason: "disabled" });
      continue;
    }
    // メンテナンス中は段と宣言で飛ばす(route と同じ判定。名指しの pnpm task <name> は運用者の意図なので止めない)
    if (task.maintenance !== "always" && skipsForMaintenance(task.maintenance, await activeMaintenanceLevel())) {
      log("info", { task: task.name, ok: true, skipped: true, reason: "maintenance" });
      continue;
    }
    const level = await activeMaintenanceLevel();
    if (!(await runTask(task.name, () => runInFreeze(level, task.maintenance, task.run)))) failed += 1;
  }
  process.exit(failed > 0 ? 1 : 0);
}

/** 名指しの 1 回(実行の記録を書く)。終了コードを返す */
async function runNamed(repoRoot: string, name: string, named: NamedTask, args: string[]): Promise<number> {
  if (named.kind === "cron" && named.task.closedBy !== null) {
    // 機能が閉じた定期タスク: 本体を呼ばずに飛ばす(走らないので記録もしない。今までどおり exit 0)
    log("info", { task: name, ok: true, skipped: true, reason: "closed", rule: named.task.closedBy });
    return 0;
  }
  let run: TaskFn;
  let maintenance: CronMaintenanceDeclaration | undefined;
  let stopKeys: () => string[] | Promise<string[]>;
  let file: string;
  let kind: "task" | "migration" | "cron";
  let local: { fileHash: string; source: string } | undefined;
  let dryRunDeclared = false;
  if (named.kind === "cron") {
    const cron = named.task;
    run = cron.run;
    maintenance = cron.maintenance;
    stopKeys = () => [];
    file = `src/app/api/cron/${cron.name}/task.ts`;
    kind = "cron";
  } else {
    const task = await loadOneShotTask(repoRoot, named.file);
    dryRunDeclared = task.dryRun === true;
    run = task.run;
    file = named.file.file;
    kind = named.file.kind;
    if (named.file.local) {
      // git に入れない移行: 読んだ中身そのもののハッシュで鍵と dry-run 済みの条件を決め、全文を記録に残す
      const source = readFileSync(path.join(repoRoot, file), "utf8");
      const fileHash = createHash("sha256").update(source).digest("hex");
      local = { fileHash, source };
      stopKeys = () => [localMigrationKey(name, fileHash)];
    } else {
      stopKeys = named.file.kind === "migration" ? () => [migrationKey(task.notice as string, name)] : () => (task.stopKeys ? task.stopKeys(args) : []);
    }
  }
  // 宣言の無い作業の --dry-run は DB に触る前に止める(記録も書かない。本当に書いてしまうのを防ぐ)
  const refusal = dryRunRefusal({ name, kind, args, dryRunDeclared });
  if (refusal) {
    log("error", { task: name, ok: false, refused: true, error: refusal });
    return 2;
  }
  await requireDatabase("pnpm task");
  // 段を 1 回読み、本体だけを凍結の範囲で走らせる(厳しい段で書くのは段を下ろす命令と "always" の定期タスクだけ)
  const level = await activeMaintenanceLevel();
  const body = run;
  const meta = { ...collectRunMeta(repoRoot, file), ...(local ? { fileHash: local.fileHash } : {}) };
  const startedAt = Date.now();
  const outcome = await executeTask({
    name,
    kind,
    args,
    meta,
    stopKeys,
    run: () => runInFreeze(level, maintenance, body),
    asSystem: (requestId, fn) => asSystem(fn, requestId),
    store: await dbTaskRunStore(),
    local,
  });
  const code = report(name, outcome, Date.now() - startedAt);
  if (local && outcome.kind === "ran" && !isDryRun(args)) {
    // 本実行の後: 作業の記録の下書き(コミットしない。人が書き足してコミットする)
    const draft = writeJournalDraft(repoRoot, {
      runId: outcome.runId,
      name,
      status: outcome.status,
      args,
      file,
      fileHash: local.fileHash,
      source: local.source,
      result: outcome.result,
      error: outcome.error,
      actor: meta.actor,
      stage: meta.stage,
      dbTarget: meta.dbTarget,
      gitSha: meta.gitSha,
      startedAt: new Date(startedAt),
    });
    log("info", { task: name, journalDraft: draft, note: "作業の記録の下書きです。なぜ・確かめたことを書き足してコミットし、終わった .local.ts は消します" });
  }
  return code;
}

function report(name: string, outcome: ExecuteOutcome, durationMs: number): number {
  if (outcome.kind === "not-recorded") {
    log("error", { task: name, ok: false, error: `実行の記録(task_runs)が書けないので走らせません: ${outcome.error}` });
    return 1;
  }
  if (outcome.kind === "needs-dry-run") {
    log("error", {
      task: name,
      ok: false,
      refused: true,
      error: `git に入れない移行は、同じ中身の dry-run が成功してから本実行します(先に pnpm task ${name} -- --dry-run。中身を変えたら dry-run からやり直し)`,
      fileHash: outcome.fileHash,
    });
    return 1;
  }
  if (outcome.kind === "refused") {
    const holders = outcome.holders.map((run) => ({ runId: run.id, status: run.status, startedAt: run.startedAt.toISOString(), keys: run.stopKeys }));
    log("error", {
      task: name,
      ok: false,
      refused: true,
      keys: outcome.keys,
      holders,
      error: "同じ止める鍵の実行が成功済み・結果不明・実行中です。走らせません(確かめた結果は pnpm task --resolve <runId> succeeded|failed)",
    });
    return 1;
  }
  const ok = outcome.status === "succeeded";
  const note = outcome.recordWritten ? {} : { recordNote: "結果を task_runs に書けませんでした(行は running のまま = 結果不明と同じに扱われる)" };
  if (outcome.status === "incomplete") {
    // 予算で区切りよく止まった: 書いた所までは確か。鍵を取らないので同じ命令をもう一度打てば続きから進む(終了コード 2 = まだ終わっていない)
    log("error", { task: name, ok: false, status: "incomplete", runId: outcome.runId, durationMs, ...outcome.result, next: `続きがあります。同じ命令(pnpm task ${name})をもう一度打ちます`, ...note });
    return 2;
  }
  log(ok ? "info" : "error", { task: name, ok, status: outcome.status, runId: outcome.runId, durationMs, ...(ok ? outcome.result : { error: outcome.error, ...(outcome.result ? { result: outcome.result } : {}) }), ...note });
  return ok ? 0 : 1;
}

/** pnpm task --resolve <runId> succeeded|failed: 人が確かめた結果で running / unknown の行を書き直す */
async function runResolve(rest: string[]): Promise<number> {
  const [runId, status] = rest;
  if (!runId || (status !== "succeeded" && status !== "failed")) {
    console.error("Usage: pnpm task --resolve <runId> succeeded|failed");
    return 1;
  }
  await requireDatabase("pnpm task --resolve");
  const row = await resolveByHand(runId, status, collectRunMeta(path.resolve(import.meta.dirname, "../../.."), null).actor);
  log("info", { resolved: true, runId: row.id, task: row.name, status: row.status });
  return 0;
}

async function main() {
  // 共有の読みの決まりの表を lib/crud に渡す(この process の cached はこの後に呼ばれる。src/wiring は道具から import() で読む)
  await import("@/wiring/cacheRules");
  // pnpm は "--" をそのまま渡してくることがあるため除去する
  const invocation = invocationOf(process.argv.slice(2).filter((arg) => arg !== "--"));
  const repoRoot = path.resolve(import.meta.dirname, "../../..");
  const cronTasks = await loadCronTasks(repoRoot);
  const oneShotTasks = listOneShotTasks(repoRoot);
  const NAMED = buildNamedTasks(cronTasks, oneShotTasks);

  switch (invocation.kind) {
    case "list":
      printList(cronTasks, oneShotTasks);
      if (invocation.usage) {
        console.log("\nUsage: pnpm task <task-name> [-- <args>] | pnpm task --due | pnpm task --resolve <runId> succeeded|failed");
        process.exit(1);
      }
      return;
    case "due":
      // 毎分の自動の回し: 記録を書かない(L1.31)
      await runDue(cronTasks);
      return;
    case "resolve":
      process.exit(await runResolve(invocation.rest));
      return;
    case "named": {
      const named = NAMED.get(invocation.name);
      if (!named) {
        console.error(`Unknown task: ${invocation.name}`);
        console.error("Available tasks:", [...NAMED.keys()].join(", "));
        process.exit(1);
      }
      process.exit(await runNamed(repoRoot, invocation.name, named, invocation.rest));
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
