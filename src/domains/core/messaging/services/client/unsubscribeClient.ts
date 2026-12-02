"use client";

// src/domains/core/messaging/services/client/unsubscribeClient.ts
//
// 確認のページ /unsubscribe の「配信を停止する」: One-Click の受け口 /api/messaging/unsubscribe?token= へ POST(ログイン不要、トークンが権限)。
// via=page = 確認のページからの停止(宣伝のメールの同意の取り下げの入口の記録。受け口の UNSUBSCRIBE_VIA_PAGE と同じ値)

import axios from "axios";

import { normalizeHttpError } from "@/lib/errors";

const PATH = "/api/messaging/unsubscribe";

/** 配信を止める(何度送っても同じ結果)。トークンが正しくなければ 400 */
export async function postUnsubscribe(token: string): Promise<void> {
  try {
    await axios.post(PATH, null, { params: { token, via: "page" } });
  } catch (error) {
    throw normalizeHttpError(error, "配信を停止できませんでした");
  }
}
