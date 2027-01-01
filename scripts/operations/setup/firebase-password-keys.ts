// scripts/operations/setup/firebase-password-keys.ts — pnpm ops setup firebase-password-keys [--env <段階>](既定 development)
// Firebase のプロジェクトのパスワードのハッシュの鍵 4 つを読み(読むだけの API 1 回)、その段階の env のファイルに書く。値は出さない。Vercel には書かない。
// 守りは 2 つ: guardEntry(write: false)= 段階のファイルを選んで読む(ここでは Firebase を読むだけ)→ 本番で書く物がある時だけ、書く直前に
//   guardDeploy(種類 env_production、pnpm ops setup env-production と同じ: 端末は production と打つ・非対話は方針 + 人の /allow evp の 1 回分)。
//   先に許可を見ないのは、読めない時・書く物が無い時に許可を使い切らないため。本体: lib.passwordKeys.ts
// 終了コード: 0 = 書いた・もう合っている / 1 = 使い方の誤り・読めない・守りが止めた。説明: scripts/operations/setup/README.md

import path from "node:path";

import { guardDeploy, guardEntry } from "../../runner/guard";
import { writePasswordKeys } from "./lib.passwordKeys";

const WHAT = "pnpm ops setup firebase-password-keys(Firebase のハッシュの鍵を env のファイルに書く)";
const repoRoot = path.resolve(import.meta.dirname, "../../..");

/** 鍵を読む先を決める env。シェルから継いだ値が勝つと、別のプロジェクトの鍵をこの段階のファイルに書いてしまう */
const SOURCE_NAMES = ["MY_SERVICE_ACCOUNT_KEY", "NEXT_PUBLIC_FIREBASE_PROJECT_ID"];

async function main(): Promise<number> {
  const target = guardEntry({ write: false, what: WHAT });
  if (target.rest.some((arg) => arg !== "--")) {
    console.error("使い方: pnpm ops setup firebase-password-keys [--env <development|staging|production>]");
    return 1;
  }
  if (target.envFile.startsWith("(")) {
    console.error("firebase-password-keys: 書く env のファイルがありません。何も書いていません");
    return 1;
  }
  const inherited = SOURCE_NAMES.filter((name) => (process.env[name] ?? "") !== (target.values[name] ?? ""));
  if (inherited.length > 0) {
    console.error(`firebase-password-keys: シェルの ${inherited.join(", ")} が ${target.envFile} の値と違います(シェルの値を外す)。何も書いていません`);
    return 1;
  }
  const result = await writePasswordKeys({
    root: repoRoot,
    envFile: target.envFile,
    stage: target.stage,
    // 設定は読み込んだ時の env から作られるので、守りが env を入れた後に読む
    readKeys: async () => (await import("@/lib/firebase/server")).readPasswordHashKeys(),
    confirmWrite: () => guardDeploy(WHAT, target.stage === "production", "env_production"),
  });
  for (const line of result.lines) (result.code === 0 ? console.log : console.error)(line);
  return result.code;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(`firebase-password-keys: ${error instanceof Error ? error.message : "読めませんでした"}\n何も書いていません`);
    process.exitCode = 1;
  },
);
