// src/lib/task/backup.default.ts
//
// タスクのバックアップの段の上流の既定(差替点 taskBackup、./extensionPoints.ts): pg_dump で名指しの表を運用者が渡すパスへ書く。
// - 引数 --backup-to=<パス>(または --backup-to <パス>)が要る。無い・置き場のフォルダが無い・同じ名前のファイルが在る・pg_dump が動かない
//   = check が TaskNotStartedError(何も書く前に止める。呼び手は段を上げる前に check を呼ぶ)
// - 接続は DATABASE_URL を PG* の環境変数に分けて渡す(パスワードを引数に出さない)。形式は custom(pg_restore で戻す)。
//   pg_dump の版はサーバーの版以上が要る(古いと pg_dump 自身が止める)
// - 結果 = { method: "pg_dump", location, tables, bytes }(呼び手が実行の記録 task_runs の結果に残す)

import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

import { TaskNotStartedError, type TaskBackup, type TaskBackupInput } from "./index";

const ARG = "--backup-to";

/** 引数の --backup-to のパス(無ければ null) */
export function backupPathOf(args: readonly string[]): string | null {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith(`${ARG}=`)) return arg.slice(ARG.length + 1) || null;
    if (arg === ARG) return args[i + 1] ?? null;
  }
  return null;
}

/** DATABASE_URL → pg_dump の環境変数 */
function pgEnv(): NodeJS.ProcessEnv {
  const raw = (process.env.DATABASE_URL ?? "").trim();
  if (!raw) throw new TaskNotStartedError("DATABASE_URL が未設定のためバックアップできません");
  const url = new URL(raw);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.replace(/^\//, "")),
  };
  const sslmode = url.searchParams.get("sslmode");
  if (sslmode) env.PGSSLMODE = sslmode;
  return env;
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { env, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => resolve({ code: null, stderr: error.message }));
    child.on("close", (code) => resolve({ code, stderr }));
  });
}

function targetOf(input: TaskBackupInput): string {
  const target = backupPathOf(input.args);
  if (!target) {
    throw new TaskNotStartedError(`${input.label}: バックアップの行き先がありません。${ARG}=<パス>(pg_dump の custom 形式のファイル)を渡してください`);
  }
  return path.resolve(target);
}

export const taskBackup: TaskBackup = {
  async check(input) {
    const target = targetOf(input);
    if (!existsSync(path.dirname(target))) throw new TaskNotStartedError(`${input.label}: バックアップの置き場のフォルダがありません: ${path.dirname(target)}`);
    if (existsSync(target)) throw new TaskNotStartedError(`${input.label}: バックアップのファイルが既に在ります(上書きしません): ${target}`);
    pgEnv();
    const version = await run("pg_dump", ["--version"], process.env);
    if (version.code !== 0) throw new TaskNotStartedError(`${input.label}: pg_dump が動きません(PostgreSQL のクライアントを入れてください): ${version.stderr.trim()}`);
  },
  async run(input) {
    const target = targetOf(input);
    if (input.tables.length === 0) throw new Error(`${input.label}: バックアップする表がありません`);
    const args = ["--format=custom", "--no-owner", "--no-privileges", `--file=${target}`, ...input.tables.map((table) => `--table=${table}`)];
    const result = await run("pg_dump", args, pgEnv());
    if (result.code !== 0) throw new Error(`${input.label}: pg_dump が失敗しました(終了コード ${result.code}): ${result.stderr.trim()}`);
    return { method: "pg_dump", location: target, tables: [...input.tables], bytes: statSync(target).size };
  },
};
