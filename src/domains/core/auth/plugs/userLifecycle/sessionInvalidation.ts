// src/domains/core/auth/plugs/userLifecycle/sessionInvalidation.ts
// 利用者が banned / security_locked / withdrawn になったら、その人の全セッションを失効させる(管理の変更・一括変更・連続失敗の自動ロック・
// 本人の退会・管理者の論理削除)。退会は、同じ users.id に戻った後に前の端末のセッションが生き返らないため。
// security_locked から戻した時(管理者のロックの解除)は自前のパスワードの資格のロックの状態(失敗の数・一時のロック)も同じ TX で消す。
// tx の段だけ:
// - 境界時刻 sessions_invalidated_at を遷移と同じ TX で書く(遷移が戻れば境界も戻る)
// - 監査 auth.session.invalidated を同じ TX で記録する

import { auditLogger } from "@/domains/core/auditLog/services/server";
import type { SessionInvalidationReason } from "@/domains/core/auth/services/server/sessionInvalidation";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { invalidateSessionBoundary } from "@/domains/core/user/services/server/sessionBoundary";
import type { UserLifecycleItem } from "@/domains/core/user/types";

import { clearPasswordLockStateOfUser } from "../../services/server/connections/store";

/** 失効させる遷移の先と、監査の理由 */
const REASON_BY_STATUS: Record<string, SessionInvalidationReason> = {
  banned: "status_ban",
  security_locked: "status_lock",
  withdrawn: "status_withdrawn",
};

export const item: UserLifecycleItem = {
  required: true,
  statusChanged: {
    tx: async (event, tx) => {
      // 管理者のロックの解除(security_locked から別の状態へ): 自前の資格のロックの状態も消す
      if (event.from === "security_locked" && event.to !== "security_locked") {
        await clearPasswordLockStateOfUser(event.userId, tx);
      }
      const reason = REASON_BY_STATUS[event.to];
      if (!reason) return;
      await invalidateSessionBoundary(event.userId, tx);
      await auditLogger.record({
        targetType: "user",
        targetId: event.userId,
        subjectUserId: event.userId,
        action: "auth.session.invalidated",
        metadata: { reason },
        tx,
      });
    },
  },
};
