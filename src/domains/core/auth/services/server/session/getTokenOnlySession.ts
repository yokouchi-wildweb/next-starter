// src/domains/core/auth/services/server/session/getTokenOnlySession.ts

import { cookies } from "next/headers";
import { connection } from "next/server";

import { parseSessionCookie } from "@/lib/jwt";
import type { SessionUser } from "@/domains/core/auth/entities/session";
import { resolveSessionUserFromTokenOnly } from "./token";

/**
 * 現在のリクエスト Cookie から、JWT クレームのみで SessionUser を取得する低レベル API。
 *
 * 戻り値の status / role / isDemo / name 等は JWT 発行時点のスナップショットであり、
 * DB の現在値とは乖離し得る (stale)。**認可判定には絶対に使わないこと。**
 * 認可は必ず DB と同期する getSessionUser / ページの守り(guard.ts)・API の Factory (= DB と同期される) 経由で行う。
 *
 * 想定する用途:
 * - 監査ログの actor_id (= userId) 抽出 — userId は JWT で十分
 * - 全 API ルート基盤でのデモユーザー判定 (isDemo) — stale 化リスクが極小
 * - その他、認可とは無関係でリクエストごとに DB を引くコストを払えない高頻度処理
 *
 * トークンが運ぶ値(認証した時刻・手段・身元)は getSessionCarried(getSessionUser.ts、失効を確かめた後の値)から読む
 */
export async function getTokenOnlySession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = parseSessionCookie(cookieStore);

  if (!token) {
    return null;
  }

  // 印がある時は request の時だけ確かめる(JWT の期限 = 今の時刻。getSessionUser.ts と同じ理由)
  await connection();
  return resolveSessionUserFromTokenOnly(token);
}
