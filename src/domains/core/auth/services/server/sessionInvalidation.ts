// src/domains/core/auth/services/server/sessionInvalidation.ts
//
// 全セッションの失効(パスワード変更の後。呼び手 setAccountPassword)。1 つの取引(送り箱の withOutbox)で:
//   1. 境界時刻 users.sessions_invalidated_at を今にする(user の invalidateSessionBoundary)
//      → resolveSessionUser が次の検証で JWT.iat < sessions_invalidated_at を拒む
//   2. 監査 auth.session.invalidated を同じ取引で記録する
//   3. 提供元がアカウントを持つ行は送り箱に auth.revokeSessions を積む(提供元の側のログインの失効 = Firebase のリフレッシュトークンの revoke)
// 取引の中で提供元を呼ばない(D58 (2)): 積んだ行はコミットの後に 1 回押し、保証は定期処理 outbox-dispatch。取引が戻れば積んだ行も戻る。
// banned / security_locked への遷移は auth の userLifecycle の項目 plugs/userLifecycle/sessionInvalidation.ts が遷移の取引の中で同じ 3 つを行う

import { randomUUID } from "node:crypto";

import { auditLogger } from "@/domains/core/auditLog/services/server";
import { withOutbox } from "@/domains/core/outbox/services/server";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { findProviderAccount } from "@/domains/core/user/services/server/finders/findProviderAccount";
import { invalidateSessionBoundary } from "@/domains/core/user/services/server/sessionBoundary";

import type { RevokeSessionsPayload } from "../../plugs/outboxHandlers/revokeSessions";

/**
 * 全セッション失効の発火理由 (監査ログ metadata.reason に格納される値)。
 *
 * - password_change: 本人 or 管理者によるパスワード変更
 * - status_ban: status=banned への遷移
 * - status_lock: status=security_locked への遷移 (連続失敗による自動 or 管理者手動)
 *
 * 追加する場合は SQL 集計クエリ・admin UI ラベルも同期して更新すること。
 */
export const SESSION_INVALIDATION_REASONS = [
  "password_change",
  "status_ban",
  "status_lock",
] as const;

export type SessionInvalidationReason =
  (typeof SESSION_INVALIDATION_REASONS)[number];

export type InvalidateSessionsForUserInput = {
  userId: string;
  reason: SessionInvalidationReason;
};

/** 提供元がアカウントを持たない providerType(自前の資格・デモ利用者)。userLifecycle の項目と同じ決まり */
const NOT_PROVIDER_HELD: ReadonlySet<string> = new Set(["local", "custom"]);

/** 対象ユーザーの全セッションを失効させる(境界時刻・監査・提供元の失効を積む、を 1 つの取引で) */
export async function invalidateSessionsForUser({ userId, reason }: InvalidateSessionsForUserInput): Promise<void> {
  await withOutbox(async ({ tx, enqueue }) => {
    // 1. DB の境界時刻(users を書くのは user のサービスだけ)
    await invalidateSessionBoundary(userId, tx);

    // 2. 監査
    await auditLogger.record({
      targetType: "user",
      targetId: userId,
      subjectUserId: userId,
      action: "auth.session.invalidated",
      metadata: { reason },
      tx,
    });

    // 3. 提供元の側のログインの失効を積む(アカウントを持つ行だけ。鍵は失効ごとに新しい)
    const account = await findProviderAccount(userId, tx);
    if (!account || NOT_PROVIDER_HELD.has(account.providerType) || !account.providerUid) return;
    const payload: RevokeSessionsPayload = { v: 1, accountId: account.providerUid };
    await enqueue({ kind: "auth.revokeSessions", payload, idempotencyKey: `${userId}:${randomUUID()}` });
  });
}
