// src/app/api/me/messaging/promotion-consent/route.ts
//
// 本人の宣伝のメールの同意(D229・D232: 後から同意を取る道は公開の部品と hook だけ。上流の画面・枠には置かない)。
// 利用者は user.userId に束ねる(client の id は信じない)。
// GET → { open, state, text }(門 messagingPromotionEmail が閉でも答える: open false = 部品を出さない)
// POST { surface } → 同意を記録(source component、文言 = サーバーの設定の値)→ 今の { open, state, text }。門が閉なら 404。
// 取り下げの口は無い(止まるのは宣伝のメールの配信停止リンクだけ)

import { NextResponse } from "next/server";

import { grantPromotionConsentFromComponent, promotionConsentViewOf } from "@/domains/core/messaging/services/server";
import { createMeRoute } from "@/wiring/apiRoute";

export const GET = createMeRoute(
  { operation: "GET /api/me/messaging/promotion-consent", operationType: "read" },
  async (_req, { user }) => NextResponse.json(await promotionConsentViewOf(user.userId)),
);

export const POST = createMeRoute(
  { operation: "POST /api/me/messaging/promotion-consent", operationType: "write" },
  async (req, { user }) => {
    const body = (await req.json().catch(() => null)) as { surface?: unknown } | null;
    return NextResponse.json(await grantPromotionConsentFromComponent(user.userId, body?.surface));
  },
);
