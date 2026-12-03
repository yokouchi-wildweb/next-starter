// src/domains/core/auth/scripts/migrations/identity-check.ts
// 身元の表の確認(1 回きりの移行、notice 20261203-151500-tables-backfill。読むだけ)。埋め戻しの漏れ・同じ身元の 2 人・正規化したメールのぶつかり
// (管理者 × 一般を含む)・切り替えの表のトリガーを数え、1 件でもあれば一覧を出して失敗する(打ち直せる: TaskRerunnableError、終了コード 1)
import { TaskRerunnableError, type OneShotTask } from "@/lib/task";

export const task: OneShotTask = {
  name: "auth:identity-check",
  notice: "20261203-151500-tables-backfill",
  run: async () => {
    const { checkCounts, runIdentityCheck } = await import("@/domains/core/auth/services/server/identity/backfill");
    const report = await runIdentityCheck();
    if (!report.ok) {
      throw new TaskRerunnableError(`身元の表の確認で止めた: ${JSON.stringify(checkCounts(report))}`, { ...report });
    }
    return { ...checkCounts(report) };
  },
};
