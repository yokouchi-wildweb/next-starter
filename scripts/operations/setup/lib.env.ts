// scripts/operations/setup/lib.env.ts — pnpm ops setup env の部品(env.ts と env.test.ts が使う)
// .env.example を写して段階の印 APP_ENV を書き、空の必須値だけ埋める。開発以外のファイルには、写した APP_BASE_URL の手元の URL(localhost)を残さず空にする。
// 既にあるファイルは上書きしない: 作った秘密の鍵(GENERATED_SECRETS)のうち、無いか空の鍵だけを足す(値の入った鍵・ほかの行は触らない)。
// skip = 作らない鍵の名前(本番のファイルで Vercel の本番にある名前。env.ts が渡す)。その行は空のまま残す(デプロイの揃えは空の鍵を Vercel に足さない)

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { AppEnv } from "@/lib/appEnv";

import { isLocalUrlValue } from "./lib.localUrl.mjs";

/** 引数なしで作るファイル(env の規則: 開発と本番の 2 つを必ず置く。src/lib/appEnv/README.md「env ファイル」) */
export const DEFAULT_ENV_FILES = [".env.development", ".env.production"] as const;

/** ファイル名から段階の印を決める(.env.staging* → staging / .env.production* → production / ほか → development) */
export const stageOf = (name: string): AppEnv =>
  name.startsWith(".env.production") ? "production" : name.startsWith(".env.staging") ? "staging" : "development";

/** APP_ENV の行を段階に書き換える(無ければ先頭に足す)。.env.example の development をそのまま本番のファイルに写さない */
const setStage = (lines: string[], stage: AppEnv): void => {
  const index = lines.findIndex((line) => /^APP_ENV=/.test(line));
  if (index >= 0) lines[index] = `APP_ENV=${stage}`;
  else lines.unshift(`APP_ENV=${stage}`);
};

/** 手元の URL が入っている行を空にする(公開の URL・空の行は触らない) */
const clearLocalUrl = (lines: string[], key: string): void => {
  const index = lines.findIndex((line) => line.startsWith(`${key}=`));
  if (index < 0 || !isLocalUrlValue(lines[index].slice(key.length + 1).trim().replace(/^['"]|['"]$/g, ""))) return;
  lines[index] = `${key}=`;
};

/** 空の行にだけ値を入れる。キーが無ければ末尾に追記する */
const fillIfEmpty = (lines: string[], key: string, value: string): "filled" | "kept" | "appended" => {
  const pattern = new RegExp(`^${key}=(.*)$`);
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(pattern);
    if (!match) continue;
    const current = match[1].trim().replace(/^['"]|['"]$/g, "");
    if (current.length > 0) return "kept";
    lines[i] = `${key}=${value}`;
    return "filled";
  }
  lines.push(`${key}=${value}`);
  return "appended";
};

/** 鍵の行に値が入っているか(fillIfEmpty と同じ読み方) */
const hasValue = (lines: readonly string[], key: string): boolean => {
  const pattern = new RegExp(`^${key}=(.*)$`);
  return lines.some((line) => {
    const match = line.match(pattern);
    return match !== null && match[1].trim().replace(/^['"]|['"]$/g, "").length > 0;
  });
};

/** setup env が乱数で作る秘密の鍵(ファイルごとに別の値)。新しい鍵はここに 1 行足す */
export const GENERATED_SECRETS: readonly { key: string; generate: () => string }[] = [
  { key: "AUTH_JWT_SECRET", generate: () => randomBytes(32).toString("base64") },
  { key: "ENCRYPTION_KEY", generate: () => randomBytes(32).toString("hex") },
  // ワンクリックの配信停止の署名の鍵(messaging の unsubscribe)
  { key: "MESSAGING_UNSUBSCRIBE_SECRET", generate: () => randomBytes(32).toString("base64url") },
  // 定期処理の呼び出しの秘密(lib cron。Vercel Cron が Authorization: Bearer に付ける。development 以外で要る)
  { key: "CRON_SECRET", generate: () => randomBytes(32).toString("base64url") },
];

export type EnvFileResult =
  | { name: string; created: false; added: string[]; skipped: string[] }
  | { name: string; created: true; stage: AppEnv; results: Record<string, "filled" | "kept" | "appended">; skipped: string[] };

export const isEnvFileName = (name: string): boolean => /^\.env(\..+)?$/.test(name) && name !== ".env.example";

/**
 * 既にあるファイルに、作った秘密の鍵のうち無いか空の鍵だけを足す(値の入った鍵・APP_BASE_URL・ほかの行は触らない)。
 * skip の鍵は作らない(空のまま)。
 * @returns 足した鍵の名前と、作らなかった(空か無い)skip の鍵の名前(足す物が無ければファイルは書かない)
 */
export function fillMissingKeys(targetPath: string, skip: ReadonlySet<string> = new Set()): { added: string[]; skipped: string[] } {
  const original = readFileSync(targetPath, "utf8");
  const lines = original.split("\n");
  // 末尾の改行を保つ(追記は最後の空行の前に入れる)
  const trailingNewline = lines.length > 0 && lines[lines.length - 1] === "";
  if (trailingNewline) lines.pop();
  const added: string[] = [];
  const skipped: string[] = [];
  for (const { key, generate } of GENERATED_SECRETS) {
    if (skip.has(key)) {
      if (!hasValue(lines, key)) skipped.push(key);
      continue;
    }
    const result = fillIfEmpty(lines, key, generate());
    if (result !== "kept") added.push(key);
  }
  if (added.length > 0) writeFileSync(targetPath, lines.join("\n") + (trailingNewline ? "\n" : ""));
  return { added, skipped };
}

/**
 * 1 つ作る。秘密はファイルごとに別の値。APP_BASE_URL は開発だけ localhost を入れ、ほかの段では写した手元の URL を空にする(本番の URL は人が決める)。
 * 既にあれば上書きせず、作った秘密の鍵のうち無いか空の鍵だけを足す(fillMissingKeys)。skip の鍵は作らない(空の行のまま)
 */
export function createEnvFile(repoRoot: string, name: string, skip: ReadonlySet<string> = new Set()): EnvFileResult {
  const targetPath = path.join(repoRoot, name);
  if (existsSync(targetPath)) return { name, created: false, ...fillMissingKeys(targetPath, skip) };
  const lines = readFileSync(path.join(repoRoot, ".env.example"), "utf8").split("\n");
  const stage = stageOf(name);
  setStage(lines, stage);
  if (stage !== "development") clearLocalUrl(lines, "APP_BASE_URL");
  const results: Record<string, "filled" | "kept" | "appended"> = {
    ...(stage === "development" ? { APP_BASE_URL: fillIfEmpty(lines, "APP_BASE_URL", "http://localhost:3000") } : {}),
  };
  const skipped: string[] = [];
  for (const { key, generate } of GENERATED_SECRETS) {
    if (skip.has(key)) {
      if (!hasValue(lines, key)) skipped.push(key);
      continue;
    }
    results[key] = fillIfEmpty(lines, key, generate());
  }
  writeFileSync(targetPath, lines.join("\n"), { mode: 0o600 });
  return { name, created: true, stage, results, skipped };
}
