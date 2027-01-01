// src/domains/core/auth/scripts/tasks/lib.firebase-password-import.ts
// タスク auth:firebase-password-import の引数・鍵の確かめ・結果。持ち込みの本体は services/server/identity/firebasePasswordImport。
// 結果と記録に出すのは件数・コード・env と権限の名前だけ(メール・名前・uid・利用者の id・ハッシュ・塩・鍵は出さない)。画面に出す文は ./lib.firebase-password-import-report.ts

import { TaskNotStartedError, TaskRerunnableError } from "@/lib/task";
import { firebaseScryptKeysProblem, type FirebaseScryptKeys } from "@/lib/passwordHash/server";

import { countsAddUp, type ImportOutcome } from "../../services/server/identity/firebasePasswordImport";

export const USAGE =
  "使い方: pnpm task auth:firebase-password-import(試し走り。件数だけ出す。--dry-run も同じ) | pnpm task auth:firebase-password-import -- --apply(本実行)。どちらも --show-ids を足すと、移さなかった人の利用者の id を理由ごとに画面に出す";

/** 鍵を env に入れる道具 */
export const KEYS_COMMAND = "pnpm ops setup firebase-password-keys --env <段階>";

const FLAGS: readonly string[] = ["--apply", "--dry-run", "--show-ids"];

/** 書くのは --apply だけの時。知らない引数と、--apply と --dry-run の両方は始める前に止める(引数の値は文に出さない)。showIds = 移さなかった人の id を画面に出す(既定は出さない) */
export function parseArgs(args: readonly string[]): { dryRun: boolean; showIds: boolean } {
  const given = args.filter((arg) => arg !== "--");
  if (given.some((arg) => !FLAGS.includes(arg))) throw new TaskNotStartedError(`知らない引数があります。${USAGE}`);
  const apply = given.includes("--apply");
  if (apply && given.includes("--dry-run")) throw new TaskNotStartedError(`--apply と --dry-run は一緒に使えません。${USAGE}`);
  return { dryRun: !apply, showIds: given.includes("--show-ids") };
}

/** ok = env の鍵がプロジェクトの物と同じ / unavailable = プロジェクトの鍵を読めない / ほか = env の鍵の誤り */
export type KeysState = "ok" | "unavailable" | "missing" | "broken" | "mismatch";
export type KeysCheck = {
  state: KeysState;
  /** 直し方(ok なら null)。env と権限の名前だけで、値は入れない */
  problem: string | null;
  /** 保存の値を作る鍵(プロジェクトの物、読めなければ env の物)。どちらも使えなければ null */
  keys: FirebaseScryptKeys | null;
};

/** プロジェクトの鍵と env の鍵を比べる。readProjectKeys の誤りの文はそのまま出す(lib firebase の readPasswordHashKeys は、権限の案内かコードだけの文を投げ、値を入れない) */
export async function checkKeys(input: {
  readProjectKeys: () => Promise<FirebaseScryptKeys>;
  envKeys: FirebaseScryptKeys;
}): Promise<KeysCheck> {
  const ownProblem = firebaseScryptKeysProblem(input.envKeys);
  let project: FirebaseScryptKeys;
  try {
    project = await input.readProjectKeys();
  } catch (error) {
    const problem = error instanceof Error ? error.message : "Firebase のプロジェクトのハッシュの設定を読めません";
    return { state: "unavailable", problem, keys: ownProblem ? null : input.envKeys };
  }
  if (firebaseScryptKeysProblem(project)) {
    return { state: "unavailable", problem: "Firebase のプロジェクトのハッシュの設定が読める形ではありません", keys: ownProblem ? null : input.envKeys };
  }
  const problem = ownProblem ?? firebaseScryptKeysProblem(input.envKeys, project);
  if (!problem) return { state: "ok", problem: null, keys: project };
  return { state: problem.problem, problem: `${problem.message}。入れ方: ${KEYS_COMMAND}`, keys: project };
}

/** 本実行は鍵がそろっていなければ始めない(違う鍵で書くと、移した人がだれもログインできない) */
export function assertKeysForApply(check: KeysCheck): void {
  if (check.state !== "ok") throw new TaskNotStartedError(`何も書いていません。${check.problem}`);
}

/** 結果 → タスクの返り値。失敗が残る・途中で止まった・件数の和が合わない = 打ち直せる失敗(件数つき) */
export function resultOf({ counts, stopped }: ImportOutcome, { dryRun, keys }: { dryRun: boolean; keys: KeysState }): Record<string, unknown> {
  const result = { dryRun, keys, ...counts };
  const again = "もう一度同じ命令を打てます(済んだ人は飛ばします)";
  if (stopped === "list") throw new TaskRerunnableError(`アカウントの一覧を最後まで取れませんでした(コードは上の記録)。${again}`, result);
  if (stopped === "brought") throw new TaskRerunnableError(`前に持ち込んだ資格を最後まで読めませんでした(コードは上の記録)。${again}`, result);
  if (!countsAddUp(counts)) throw new TaskRerunnableError("件数の和が、読んだパスワードのアカウントの数と合いません(道具の誤り)", result);
  if (counts.failed > 0) throw new TaskRerunnableError(`${counts.failed} 件が失敗しました(コードは上の記録)。${again}`, result);
  return result;
}
