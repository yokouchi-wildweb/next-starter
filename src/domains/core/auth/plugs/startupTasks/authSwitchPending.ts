// src/domains/core/auth/plugs/startupTasks/authSwitchPending.ts
//
// 点 startupTasks(起動時の処理、宣言 src/lib/startup/extensionPoints.ts)の auth の項目: 認証の切り替えを待っていれば
// 起動ごとに 1 行『認証の切り替え待ち』を出す(D103。判断は services/server/identity/switchGate.ts の isSwitchDone と同じ)。
// 待ちの間、ログイン・本登録・資格の操作・接続を足す操作は 503 auth_switch_pending。済ませるのは pnpm task auth:switch(auth の Internals.md「切り替えの命令」)。
// DB が未設定なら何も出さない。守りと一緒に最後の計画書の区切りで消す

import type { StartupTask } from "@/lib/startup/points";

export const task: StartupTask = {
  name: "authSwitchPending",
  run: async () => {
    const { isSwitchDone } = await import("@/domains/core/auth/services/server/identity/switchGate");
    if (await isSwitchDone()) return;
    console.warn(
      JSON.stringify({
        event: "認証の切り替え待ち",
        domain: "auth",
        detail: "切り替えの命令の成功の記録が無く、身元の行の無い利用者が居ます。ログイン・登録は 503 を返します。pnpm task auth:switch を流してください(auth の Internals.md「切り替えの命令」)",
      }),
    );
  },
};
