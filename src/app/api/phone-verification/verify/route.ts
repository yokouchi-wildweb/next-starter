// src/app/api/phone-verification/verify/route.ts

import { NextResponse } from "next/server";

import { createApiRoute } from "@/wiring/apiRoute";
import { verifyPhone } from "@/domains/core/phoneVerification/services/server";

/**
 * 電話番号の証しを照らし、DBを更新する
 * POST /api/phone-verification/verify
 */
export const POST = createApiRoute(
  {
    operation: "POST /api/phone-verification/verify",
    operationType: "write",
    access: "authenticated",
  },
  async (req, { user }) => {
    const json = await req.json();

    const result = await verifyPhone({
      userId: user.userId,
      input: json,
    });

    return NextResponse.json({
      phoneNumber: result.phoneNumber,
      phoneVerifiedAt: result.phoneVerifiedAt.toISOString(),
    });
  }
);
