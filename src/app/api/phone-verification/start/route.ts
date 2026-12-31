// src/app/api/phone-verification/start/route.ts

import { NextResponse } from "next/server";

import { createApiRoute } from "@/wiring/apiRoute";
import { startPhoneVerification } from "@/domains/core/phoneVerification/services/server";
import { getClientIp } from "@/lib/request";

/**
 * 電話番号の確認を始める(番号の重なりを確かめ、選んだ実装の start の結果をそのまま返す)
 * POST /api/phone-verification/start
 */
export const POST = createApiRoute(
  {
    operation: "POST /api/phone-verification/start",
    operationType: "write",
    access: "authenticated",
  },
  async (req, { user }) => {
    const json = await req.json();

    const result = await startPhoneVerification({
      userId: user.userId,
      input: json,
      ip: await getClientIp(),
    });

    return NextResponse.json(result);
  }
);
