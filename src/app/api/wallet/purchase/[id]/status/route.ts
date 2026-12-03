// src/app/api/wallet/purchase/[id]/status/route.ts

import { NextResponse } from "next/server";

import { createApiRoute } from "@/wiring/apiRoute";
import { purchaseRequestService } from "@/domains/core/purchaseRequest/services/server/purchaseRequestService";

type Params = { id: string };

export const GET = createApiRoute<Params, unknown, "authenticated">(
  {
    operation: "GET /api/wallet/purchase/[id]/status",
    // 提供元に問い合わせて購入を完了・失敗にする。止めると進行中の支払いを取りこぼすので厳しい段でも通す
    maintenance: "always",
    operationType: "read",
    access: "authenticated",
  },
  async (_req, { params, user }) => {
    const { id } = params;

    if (!id) {
      return NextResponse.json({ message: "リクエストIDが指定されていません。" }, { status: 400 });
    }

    const purchaseRequest = await purchaseRequestService.getPurchaseStatusForUser(
      id,
      user.userId,
    );

    if (!purchaseRequest) {
      return NextResponse.json({ message: "購入リクエストが見つかりません。" }, { status: 404 });
    }

    return {
      id: purchaseRequest.id,
      status: purchaseRequest.status,
      walletType: purchaseRequest.wallet_type,
      amount: purchaseRequest.amount,
      paymentAmount: purchaseRequest.payment_amount,
      completedAt: purchaseRequest.completed_at,
      errorCode: purchaseRequest.error_code,
      errorMessage: purchaseRequest.error_message,
      milestoneResults: purchaseRequest.milestone_results ?? null,
    };
  },
);
