// src/domains/core/auth/services/client/connections.ts
// 本人の連携サービス(連携している外部アカウント)の client サービス(auth.account、D59 D54 (5) D91 (c)、指令 32 のルート)。
// - fetchMyConnections: 一覧(GET /api/me/connections)
// - removeMyConnectionUse: 提供元 × 用途の許可を外す(DELETE /api/me/connections/[provider]/[use])。404 = つながりが無い / 409 = 最後のログインの方法
// - claimTicket: 外部ログインが本登録済みのメールに当たった時の券(Cookie)を、ログインした本人に結ぶ(POST /api/me/connections/claim-ticket)。
//   400 ticket_invalid / 409 held_by_other・limit_reached
// 誤りは normalizeHttpError を通した HttpError(本文の code は signupErrorOf で読む)

"use client";

import axios from "axios";

import type { AccountConnection } from "@/domains/core/auth/services/server/account";
import { normalizeHttpError } from "@/lib/errors";

export type { AccountConnection };

export async function fetchMyConnections(): Promise<AccountConnection[]> {
  try {
    const { data } = await axios.get<{ connections: AccountConnection[] }>("/api/me/connections");
    return data.connections;
  } catch (error) {
    throw normalizeHttpError(error, "連携サービスを読めませんでした");
  }
}

export async function removeMyConnectionUse(provider: string, use: string): Promise<void> {
  try {
    await axios.delete(`/api/me/connections/${encodeURIComponent(provider)}/${encodeURIComponent(use)}`);
  } catch (error) {
    throw normalizeHttpError(error, "つながりを外せませんでした");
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
