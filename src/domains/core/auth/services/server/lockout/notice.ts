// src/domains/core/auth/services/server/lockout/notice.ts
//
// 一般の利用者への、一時のロックの知らせ(auth.loginLocked)。続くロックの最初の 1 回だけ送る:
// 失敗の数がロックの始まりの線にちょうど届くのは、数が 0 に戻るまでに 1 回だけ。
// - 送り箱に積み(auth.notifyLoginLocked)、応答の後に送る。ログインの答えを待たせず、変えない
// - 送り箱の機能が閉じている fork(自前のパスワードだけの fork は閉じてよい)では、同じ送信を応答の後に 1 回だけ試す

import { after } from "next/server";

import { message as loginLockedMessage } from "@/domains/core/auth/plugs/messages/loginLocked";
import type { NotifyLoginLockedPayload } from "@/domains/core/auth/plugs/outboxHandlers/notifyLoginLocked";
import { messagingService } from "@/domains/core/messaging/services/server";
import { getRoleCategory } from "@/domains/core/user/constants";
import type { User } from "@/domains/core/user/entities";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端の finder から読む)
import { findUserById } from "@/domains/core/user/services/server/finders/findUserById";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { isDomainError } from "@/lib/errors";
import { formatDateJa } from "@/utils/date";

import { enqueueInTxIfOpen } from "../outboxScope";
import type { TakenAttempt } from "./attempt";
import { lockoutPolicyOf } from "./policy";

/** 知らせに出す時刻(日本時間) */
export const noticeTime = (date: Date): string => formatDateJa(date, { format: "YYYY/M/D H:mm:ss" }) ?? "";

/** 知らせを届けられる人か(退会者には案内を出さない、D124) */
const reachable = (user: Pick<User, "status" | "email">): boolean => user.status !== "withdrawn" && Boolean(user.email);

/** 誤りで一時のロックになった時に呼ぶ。知らせる場合だけ送信を頼む。投げない */
export async function notifyFirstShortLock(user: User, { next }: Pick<TakenAttempt, "next">): Promise<void> {
  if (!next.lockedUntil || next.failedLoginCount !== lockoutPolicyOf(user.role).shortLockThreshold) return;
  if (getRoleCategory(user.role) !== "user" || !reachable(user)) return;

  const payload: NotifyLoginLockedPayload = {
    v: 1,
    userId: user.id,
    lockedAt: next.lastFailedLoginAt.toISOString(),
    lockedUntil: next.lockedUntil.toISOString(),
  };
  const key = `${user.id}:${payload.lockedUntil}`;
  try {
    const job = await db.transaction((tx) =>
      enqueueInTxIfOpen(tx as DbTransaction, { kind: "auth.notifyLoginLocked", payload, idempotencyKey: key }),
    );
    if (job) return;
    after(() => sendLoginLockedNotice(payload, key).catch(warn));
  } catch (error) {
    warn(error);
  }
}

function warn(error: unknown): void {
  console.warn("[lockout] failed to send the login-locked notice:", error instanceof Error ? error.name : "unknown");
}

/**
 * 知らせを送る。同じ sendKey では 1 通だけ: 送信がもう作られていれば(409)何もしない。
 * 作った後の一時の失敗の送り直しは messaging の定期処理が持つ
 */
export async function sendLoginLockedNotice({ userId, lockedAt, lockedUntil }: NotifyLoginLockedPayload, sendKey: string): Promise<void> {
  const user = await findUserById(userId);
  if (!user || !reachable(user)) return;
  const [from, until] = [new Date(lockedAt), new Date(lockedUntil)];
  try {
    await messagingService.sendMessage(loginLockedMessage, {
      recipient: { userId },
      vars: {
        lockedAt: noticeTime(from),
        minutes: String(Math.max(1, Math.round((until.getTime() - from.getTime()) / 60_000))),
        lockedUntil: noticeTime(until),
      },
      idempotencyKey: `auth.loginLocked:${sendKey}`,
    });
  } catch (error) {
    if (isDomainError(error) && error.status === 409) return;
    throw error;
  }
}
