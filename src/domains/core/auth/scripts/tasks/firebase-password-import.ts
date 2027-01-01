// src/domains/core/auth/scripts/tasks/firebase-password-import.ts
// Firebase のパスワードを自前の資格に持ち込む。本人は今のパスワードのまま自前のログインに入れる(次のログインで今の形のハッシュに替わる)。
// - pnpm task auth:firebase-password-import = 試し走り(--dry-run も同じ) | -- --apply = 本実行。何度でも打てる(済んだ人は飛ばす)
// - 終わりに日本語のまとめと次の命令を画面に出す(その下の JSON の 1 行は共通のランナーが出す)。--show-ids = 移さなかった人の利用者の id も画面だけに出す
// - Firebase は読むだけ(アカウントの一覧・プロジェクトのハッシュの設定)。アカウント・利用者の行・状態は変えない
// - 本実行は、env の鍵 4 つがプロジェクトの物と同じ時だけ始まる(入れる道具 pnpm ops setup firebase-password-keys)
// - 持ち主は同じ段階の DB に聞く: 段階(--env)ごとに 1 回打つ。厳しいメンテの中でも書ける(資格を書く取引だけ)
// 引数・鍵・結果: ./lib.firebase-password-import.ts | 画面の文: ./lib.firebase-password-import-report.ts | 判断と件数の意味: services/server/identity/firebasePasswordImport
import type { NotMovedPeople } from "@/domains/core/auth/services/server/identity/firebasePasswordImport";
import { type OneShotTask, TaskNotStartedError } from "@/lib/task";

/** 1 回に取る件数(Admin SDK の上限) */
const PAGE_SIZE = 1000;

export const task: OneShotTask = {
  name: "auth:firebase-password-import",
  dryRun: true,
  run: async () => {
    const { assertKeysForApply, checkKeys, parseArgs, resultOf } = await import("./lib.firebase-password-import");
    const { nextLines, notMovedIdLines, summaryLines } = await import("./lib.firebase-password-import-report");
    const { errorCodeOf } = await import("./lib.safeErrorCode");
    const { dryRun, showIds } = parseArgs(process.argv.slice(3));

    const { getServerAuth, isFirebaseServerConfigured, readPasswordHashKeys } = await import("@/lib/firebase/server");
    const { firebasePasswordHashKeys } = await import("@/lib/firebase");
    if (!isFirebaseServerConfigured()) {
      throw new TaskNotStartedError("Firebase のサーバーの鍵がありません。Firebase を使ったことのないプロジェクトは、することがありません");
    }
    let auth: ReturnType<typeof getServerAuth>;
    try {
      auth = getServerAuth();
    } catch (error) {
      // 鍵の誤りの文は lib/firebase が作る(鍵の値は含まない)
      throw new TaskNotStartedError(error instanceof Error ? error.message : "Firebase を初期化できません");
    }
    const projectId = auth.app.options.projectId;
    if (!projectId) throw new TaskNotStartedError("Firebase の projectId がありません(NEXT_PUBLIC_FIREBASE_PROJECT_ID)");

    const check = await checkKeys({ readProjectKeys: readPasswordHashKeys, envKeys: firebasePasswordHashKeys() });
    if (!dryRun) assertKeysForApply(check);
    else if (check.problem) console.warn(`本実行(--apply)はまだ始められません。${check.problem}`);

    const { firebaseAccountIssuer } = await import("@/lib/authBackend/server");
    const { importFirebasePasswords } = await import("@/domains/core/auth/services/server/identity/firebasePasswordImport");
    const { getAppEnv } = await import("@/lib/appEnv");
    const notMoved: NotMovedPeople[] = [];
    const outcome = await importFirebasePasswords({
      issuer: firebaseAccountIssuer(projectId),
      keys: check.keys,
      dryRun,
      listPage: (pageToken) => auth.listUsers(PAGE_SIZE, pageToken),
      logFailure: (step, error) =>
        console.error(JSON.stringify({ level: "error", scope: "auth:firebase-password-import", step, code: errorCodeOf(error) })),
      onNotMoved: showIds ? (people) => notMoved.push(people) : undefined,
    });
    const lines = [
      ...summaryLines(outcome, { dryRun }),
      ...(showIds ? notMovedIdLines(notMoved, outcome) : []),
      ...nextLines(outcome, { dryRun, keys: check.state, stage: getAppEnv() }),
    ];
    console.log(lines.join("\n"));
    return resultOf(outcome, { dryRun, keys: check.state });
  },
};
