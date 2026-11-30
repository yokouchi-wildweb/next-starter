// src/domains/core/auth/plugs/userLifecycle/sessionInvalidation.ts
// 利用者が banned / security_locked になったら、その人の全セッションを失効させる(管理の変更・一括変更・連続失敗の自動ロック)。
// - tx の段: 境界時刻 sessions_invalidated_at を遷移と同じ TX で書く(遷移が戻れば境界も戻る)
// - afterCommit: 提供元の側のログインの失効(口 auth の revokeSessions、best effort)と監査 auth.session.invalidated
// 提供元の UID は providerUid があれば渡す(今までと同じ。在らない UID は口の実装が成功として扱う)

import { completeSessionInvalidation, type SessionInvalidationReason } from "@/domains/core/auth/services/server/sessionInvalidation";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { findProviderAccount } from "@/domains/core/user/services/server/finders/findProviderAccount";
import { invalidateSessionBoundary } from "@/domains/core/user/services/server/sessionBoundary";
import type { UserLifecycleItem } from "@/domains/core/user/types";

/** 失効させる遷移の先と、監査の理由 */
const REASON_BY_STATUS: Record<string, SessionInvalidationReason> = {
  banned: "status_ban",
  security_locked: "status_lock",
};

export const item: UserLifecycleItem = {
  required: true,
  statusChanged: {
    tx: async (event, tx) => {
      if (!REASON_BY_STATUS[event.to]) return;
      await invalidateSessionBoundary(event.userId, tx);
    },
    afterCommit: async (event) => {
      const reason = REASON_BY_STATUS[event.to];
      if (!reason) return;
      const account = await findProviderAccount(event.userId);
      await completeSessionInvalidation({ userId: event.userId, providerUid: account?.providerUid, reason });
    },
  },
};
