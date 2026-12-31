// src/domains/core/auth/scripts/tasks/phone-provider-unlink.ts
// アプリの利用者の Firebase のアカウントから電話番号(電話の提供元)を外す。番号は利用者の行だけが持ち、前の番号は提供元に要らない。
// - pnpm task auth:phone-provider-unlink = 試し走り(件数だけ。--dry-run も同じ) | -- --apply = 本実行。何度でも打てる(済んだ物は飛ばす)
// - アカウントは消さない。ほかの欄(メール・パスワード・ほかの提供元・無効の印)と DB は変えない。利用者の物でないアカウントは数えるだけ
// - 持ち主は同じ段階の DB に聞く: 段階(--env)ごとに 1 回打つ
// 中身と件数の意味: ./lib.phone-provider-unlink.ts
import { type OneShotTask, TaskNotStartedError } from "@/lib/task";

/** 1 回に取る件数(Admin SDK の上限) */
const PAGE_SIZE = 1000;

export const task: OneShotTask = {
  name: "auth:phone-provider-unlink",
  dryRun: true,
  run: async () => {
    const { parseArgs, unlinkPhoneProviders } = await import("./lib.phone-provider-unlink");
    const { dryRun } = parseArgs(process.argv.slice(3));

    const { getServerAuth, isFirebaseServerConfigured } = await import("@/lib/firebase/server");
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
    const { isAppAccount } = await import("@/domains/core/auth/services/server/identity/isAppAccount");

    return unlinkPhoneProviders({
      dryRun,
      listPage: (pageToken) => auth.listUsers(PAGE_SIZE, pageToken),
      isAppAccount,
      // phoneNumber: null = 電話の提供元だけを外す(SDK が deleteProvider ["phone"] にして送る)
      unlinkPhone: async (accountId) => {
        await auth.updateUser(accountId, { phoneNumber: null });
      },
      logFailure: (failure) => console.error(JSON.stringify({ level: "error", scope: "auth:phone-provider-unlink", ...failure })),
    });
  },
};
