// src/domains/core/auth/services/client/connections.ts
// 本人の連携サービス(提供元ごとのつながり)の client サービス(auth.account、D146 D151 (3) D59 D91 (c))。
// - fetchMyConnections: 一覧(GET /api/me/connections、開いた提供元ごとに 1 行)
// - disconnectMyConnection: 提供元のつながりを解く = 用途の許可を全部外す(DELETE /api/me/connections/[provider])。404 = つながりが無い / 409 = 最後のログインの方法
// - つなぐのは画面の移る開始の route(./connectionStartUrl.ts の connectionStartUrl)
// - claimTicket: 外部ログインが本登録済みのメールに当たった時の券(Cookie)を、ログインした本人に結ぶ(POST /api/me/connections/claim-ticket)。
//   400 ticket_invalid / 409 held_by_other・limit_reached
// 誤りは normalizeHttpError を通した HttpError(本文の code は signupErrorOf で読む)

"use client";

import axios from "axios";

import type { AccountConnection, AccountConnectionStop } from "@/domains/core/auth/services/server/account";
import { normalizeHttpError } from "@/lib/errors";

export type { AccountConnection, AccountConnectionStop };

export async function fetchMyConnections(): Promise<AccountConnection[]> {
  try {
    const { data } = await axios.get<{ connections: AccountConnection[] }>("/api/me/connections");
    return data.connections;
  } catch (error) {
    throw normalizeHttpError(error, "連携サービスを読めませんでした");
  }
}

export async function disconnectMyConnection(provider: string): Promise<void> {
  try {
    await axios.delete(`/api/me/connections/${encodeURIComponent(provider)}`);
  } catch (error) {
    throw normalizeHttpError(error, "連携を解除できませんでした");
  }
}

export async function claimTicket(): Promise<{ provider: string }> {
  try {
    const { data } = await axios.post<{ provider: string }>("/api/me/connections/claim-ticket");
    return data;
  } catch (error) {
    throw normalizeHttpError(error, "アカウントをつなげませんでした");
  }
}
