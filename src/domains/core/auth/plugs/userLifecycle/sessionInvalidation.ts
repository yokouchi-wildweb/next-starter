// src/domains/core/auth/plugs/userLifecycle/sessionInvalidation.ts
// 利用者が banned / security_locked / withdrawn になったら、その人の全セッションを失効させる(管理の変更・一括変更・連続失敗の自動ロック・
// 本人の退会・管理者の論理削除)。退会は、同じ users.id に戻った後に前の端末のセッションが生き返らないため。
// security_locked から戻した時(管理者のロックの解除)は自前のパスワードの資格のロックの状態(失敗の数・一時のロック)も同じ TX で消す。
// tx の段だけ(取引の中で提供元を呼ばない、D58 (4)):
// - 境界時刻 sessions_invalidated_at を遷移と同じ TX で書く(遷移が戻れば境界も戻る)
// - 監査 auth.session.invalidated を同じ TX で記録する
// - 提供元がアカウントを持つ行は送り箱に積む: auth.revokeSessions(提供元の側のログインの失効)、banned は auth.disableAccount(true)。
//   banned から active に戻した時は auth.disableAccount(false)。security_locked は無効にしない(再設定で解くため)。
//   withdrawn も無効にしない(登録の道で戻れるため。戻す時に有効にする物も無い)
// 積んだ行は入口の合図が本体の後に 1 回押す(送り箱の enqueueOutbox が積む。保証は定期処理 outbox-dispatch)

import { randomUUID } from "node:crypto";

import { auditLogger } from "@/domains/core/auditLog/services/server";
import type { SessionInvalidationReason } from "@/domains/core/auth/services/server/sessionInvalidation";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { invalidateSessionBoundary } from "@/domains/core/user/services/server/sessionBoundary";
import type { UserLifecycleItem } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { clearPasswordLockStateOfUser } from "../../services/server/connections/store";
import { providerAccountOf } from "../../services/server/identity/identityReads";
import { enqueueInTx } from "../../services/server/outboxScope";
import type { DisableAccountPayload } from "../outboxHandlers/disableAccount";
import type { RevokeSessionsPayload } from "../outboxHandlers/revokeSessions";

/** 失効させる遷移の先と、監査の理由 */
const REASON_BY_STATUS: Record<string, SessionInvalidationReason> = {
  banned: "status_ban",
  security_locked: "status_lock",
  withdrawn: "status_withdrawn",
};

/** 遷移ごとに 1 行積む(鍵は遷移ごとに新しい: 同じ人の 2 度目の ban も積む。押すのは入口の合図) */
async function enqueueTransition(
  tx: DbTransaction,
  input: { kind: "auth.revokeSessions"; payload: RevokeSessionsPayload } | { kind: "auth.disableAccount"; payload: DisableAccountPayload },
  userId: string,
): Promise<void> {
  await enqueueInTx(tx, { ...input, idempotencyKey: `${userId}:${randomUUID()}` });
}

export const item: UserLifecycleItem = {
  required: true,
  statusChanged: {
    tx: async (event, tx) => {
      // 管理者のロックの解除(security_locked から別の状態へ): 自前の資格のロックの状態も消す(users の列は changeStatus が消す、D29)
      if (event.from === "security_locked" && event.to !== "security_locked") {
        await clearPasswordLockStateOfUser(event.userId, tx);
      }
      const reason = REASON_BY_STATUS[event.to];
      const reEnabled = event.from === "banned" && event.to === "active";
      if (!reason && !reEnabled) return;

      if (reason) {
        await invalidateSessionBoundary(event.userId, tx);
        await auditLogger.record({
          targetType: "user",
          targetId: event.userId,
          subjectUserId: event.userId,
          action: "auth.session.invalidated",
          metadata: { reason },
          tx,
        });
      }

      // 選んだ実装のアカウントの id(身元の表から。持たなければ積まない)
      const accountId = (await providerAccountOf(event.userId, tx))?.subject;
      if (!accountId) return;
      if (reason) await enqueueTransition(tx, { kind: "auth.revokeSessions", payload: { v: 1, accountId } }, event.userId);
      if (event.to === "banned") {
        await enqueueTransition(tx, { kind: "auth.disableAccount", payload: { v: 1, accountId, disabled: true } }, event.userId);
      }
      if (reEnabled) {
        await enqueueTransition(tx, { kind: "auth.disableAccount", payload: { v: 1, accountId, disabled: false } }, event.userId);
      }
    },
  },
};
