// src/domains/core/demo/services/server/guestExpiry.ts
//
// ゲストのデモ利用者の期限の削除(増設点 expiryRules の項目 ../../plugs/expiryRules/guestDemoUsers.ts の remove)。
// 1 本の定期処理 expiry-prune が選んだ鍵(users.id)の束ごとに呼ぶ。行を消すのは user の公開の手順 userService.hardDelete だけ
// (監査 user.hard_deleted・節目 hardDeleting・ファイルの片付けを通る。users へ直の DELETE はしない)。
// - 1 人ずつ: 消す直前に行を読み直し、まだゲストで最後の利用が期限より前かを確かめる(選んだ後にログインした人は残す)
// - もう無い行・hardDelete の 404(その間に消えた)は消せたと数える
// - 1 人の失敗は failed に積んで次の人へ(次の回にもう一度選ばれる)

import { demoConfig } from "@/domains/core/demo/config";
import { identitiesOf } from "@/domains/core/auth/services/server/identity";
import { guestLastActiveAt, isGuestDemoUser } from "@/domains/core/demo/utils/guestDemoUser";
import { userService } from "@/domains/core/user/services/server/userService";
import type { ExpiryRemoveContext, ExpiryRemoveResult } from "@/lib/cron/points";
import { DomainError } from "@/lib/errors";

/** 監査 user.hard_deleted の reason */
export const GUEST_DEMO_EXPIRED_REASON = "demo_guest_expired";

const DAY_MS = 24 * 60 * 60 * 1000;

/** 期限の境目(この時刻より前に最後に使った行を消す) */
export function guestExpiryCutoff(now: Date, days: number = demoConfig.guestExpiry.days): Date {
  return new Date(now.getTime() - Math.floor(days) * DAY_MS);
}

const isNotFound = (error: unknown) => error instanceof DomainError && error.status === 404;

export async function removeExpiredGuestDemoUsers(keys: string[], ctx: Pick<ExpiryRemoveContext, "now">): Promise<ExpiryRemoveResult> {
  const cutoff = guestExpiryCutoff(ctx.now);
  let removed = 0;
  const failed: ExpiryRemoveResult["failed"] = [];

  for (const userId of keys) {
    try {
      const user = await userService.getWithDeleted(userId);
      if (!user) {
        removed += 1;
        continue;
      }
      const lastActive = guestLastActiveAt(user);
      // 選んだ後に変わった(ログインした・ゲストでなくなった): 残す。消せたとも失敗とも数えない
      if (!lastActive || lastActive >= cutoff) continue;
      if (!isGuestDemoUser(user, (await identitiesOf(userId)).length)) continue;
      await userService.hardDelete({ userId, reason: GUEST_DEMO_EXPIRED_REASON });
      removed += 1;
    } catch (error) {
      if (isNotFound(error)) {
        removed += 1;
        continue;
      }
      failed.push({ key: userId, error: error instanceof Error ? error.message : String(error) });
    }
  }

  return { removed, failed };
}
