// src/app/api/webhook/[provider]/route.ts

import { NextResponse } from "next/server";

import { receiveConnectionEvents } from "@/domains/core/auth/services/server/connections";
import { createApiRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

type Params = { provider: string };

/**
 * 提供元の出来事の汎用の受け口(D54 (6) D61 (4)): connectionProviders の項目 [provider] の webhook で署名を確かめ、出来事に解き、
 * 出来事ごとに受け取りの記録(providerEvent)を書いてから、増設点 connectionEvents の項目へ渡す(本体は auth の receiveConnectionEvents)。
 * 処理済みの重複は渡さない。メンテナンスはどの段でも受け("always")、厳しい段は記録だけ(cron connection-events-replay が後で流す)。
 * LINE の受け口 /api/webhook/line はこの [provider] = line(LINE Developers の Webhook URL はそのまま)。
 * 同じ階層の静的な受け口(/api/webhook/messaging/…・/api/webhook/payment)はそちらが先に当たる。
 * 知らない・webhook の設定が揃わない提供元 = 404、署名が通らない = 401、本文が解けない = 400。
 * 処理の失敗は 200 のまま(提供元は 200 でないと再送を繰り返す。失敗した行は後で流し直す)
 */
export const POST = createApiRoute<Params, unknown, "public">(
  {
    operation: "POST /api/webhook/[provider]",
    // 提供元の出来事は止めずに受け取りを記録する(D61 (4))
    maintenance: "always",
    operationType: "write",
    access: "public",
    skipForDemo: false,
  },
  async (req, { params }) => {
    const rawBody = await req.text();
    await receiveConnectionEvents({
      registry: connectionProviderRegistry,
      providerName: params.provider,
      rawBody,
      headers: req.headers,
    });
    return NextResponse.json({ success: true });
  },
);
