// src/app/api/webhook/line/route.ts

import { NextResponse } from "next/server";

import { userLineProfileWebhookHandlers } from "@/domains/core/userLineProfile/extensions/userLineProfileWebhookHandlers";
import { gate } from "@/featureGate";
import { receiveWebhookEvents } from "@/domains/core/userLineProfile/services/server/receiveWebhookEvents";
import { createApiRoute } from "@/wiring/apiRoute";
import { parseWebhookRequest } from "@/lib/line";

/**
 * LINE Webhook 受信エンドポイント。
 * x-line-signature ヘッダーで署名検証を行い、イベントごとに受け取りの記録(providerEvent、webhookEventId)を書いてから、
 * userLineProfile の点 userLineProfileWebhookHandlers の項目(閉じたドメインの項目は外す)へ渡す。処理済みの重複は渡さない。
 * メンテナンスはどの段でも受け("always")、厳しい段は記録だけ(処理は後で、02-5)。LINE の再送は既定で切なので止めると失う
 *
 * LINE Platform は 200 を返さないと再送を繰り返すため、
 * イベント処理でエラーが発生しても 200 を返す。
 */
export const POST = createApiRoute(
  {
    operation: "POST /api/webhook/line",
    // 提供元の出来事は止めずに受け取りを記録する(D61 (4))
    maintenance: "always",
    operationType: "write",
    access: "public",
    skipForDemo: false,
  },
  async (req) => {
    let events;
    try {
      ({ events } = await parseWebhookRequest(req.clone()));
    } catch (err) {
      // 署名検証失敗
      console.error("[LINE Webhook] 署名検証エラー:", err);
      return NextResponse.json(
        { success: false, error: "invalid_signature" },
        { status: 401 },
      );
    }

    await receiveWebhookEvents(events, gate.plugs(userLineProfileWebhookHandlers).map((entry) => entry.plug));
    return NextResponse.json({ success: true });
  },
);
