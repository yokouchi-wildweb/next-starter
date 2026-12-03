// src/domains/core/auth/scripts/migrations/identity-backfill.ts
// 身元の表の埋め戻し(1 回きりの移行、notice 20261203-151500-tables-backfill)。今の users・user_line_profiles・user_x_profiles から
// 身元・用途の許可・パスワードの資格・提供元の鍵・情報を作る(services/server/identity/backfill)。何度流しても同じ(身元・許可は一意の鍵で何もしない、パスワード・鍵・情報は古い表の値に書き直す)。
// 締切で止まれば incomplete(終了コード 2、同じ命令で続きから)。メンテの厳しい段では書けない(write_frozen): 厳しい段で流すのは auth:switch
import { taskIncomplete, type OneShotTask } from "@/lib/task";

export const task: OneShotTask = {
  name: "auth:identity-backfill",
  notice: "20261203-151500-tables-backfill",
  run: async () => {
    const { runIdentityBackfill } = await import("@/domains/core/auth/services/server/identity/backfill");
    const result = await runIdentityBackfill();
    return result.incomplete ? taskIncomplete({ ...result }) : { ...result };
  },
};
