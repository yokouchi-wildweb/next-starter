// src/app/api/admin/wallet/[userId]/adjust/route.ts

import { NextResponse } from "next/server";
import { z } from "zod";

import { createApiRoute } from "@/wiring/apiRoute";
import { resolveAdminAdjustReason } from "@/domains/core/wallet/services/server/wrappers/reasonKey";
import { walletConfig, type WalletType } from "@/domains/wallet/config";
import { REASON_CATEGORY_VALUES } from "@/domains/walletHistory/config";
import { walletService } from "@/domains/core/wallet/services/server/walletService";
import type { WalletAdjustRequestPayload } from "@/domains/core/wallet/services/types";
import { WalletHistoryMetaSchema } from "@/domains/core/walletHistory/entities/schema";

type Params = { userId: string };

const walletTypeValues = Object.keys(walletConfig.currency) as [WalletType, ...WalletType[]];

const WalletAdjustPayloadSchema = z
  .object({
    walletType: z.enum(walletTypeValues),
    changeMethod: z.enum(["INCREMENT", "DECREMENT", "SET"]),
    amount: z.coerce.number().int().min(0),
    reason: z
      .string()
      .trim()
      .max(200, { message: "理由は200文字以内で入力してください。" })
      .optional(),
    // 省略 = admin_adjustment(固定キー admin_adjustment)。reasonKey を渡すと区分は種類から決まる
    reasonCategory: z.enum(REASON_CATEGORY_VALUES).optional(),
    reasonKey: z.string().trim().min(1).max(100).optional(),
    requestBatchId: z.string().uuid().optional(),
    meta: WalletHistoryMetaSchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.changeMethod !== "SET" && data.amount <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "増減額は1以上の整数で指定してください。",
        path: ["amount"],
      });
    }
  });

export const POST = createApiRoute<Params, unknown, { roleCategories: string[] }>(
  {
    operation: "POST /api/admin/wallet/[userId]/adjust",
    operationType: "write",
    access: { roleCategories: ["admin"] },
    skipForDemo: false,
  },
  async (req, { params, user }) => {
    const { userId } = params;

    if (!userId) {
      return NextResponse.json({ message: "ユーザーIDが指定されていません。" }, { status: 400 });
    }

    let payload: WalletAdjustRequestPayload;
    try {
      const json = await req.json();
      const parsed = WalletAdjustPayloadSchema.safeParse(json);
      if (!parsed.success) {
        const errorMessage = parsed.error.errors[0]?.message ?? "入力値が不正です。";
        return NextResponse.json({ message: errorMessage }, { status: 400 });
      }
      payload = parsed.data as WalletAdjustRequestPayload;
    } catch {
      return NextResponse.json({ message: "リクエストボディの解析に失敗しました。" }, { status: 400 });
    }

    const mergedMeta = {
      ...(payload.meta ?? {}),
      adminId: user.userId,
    };

    const result = await walletService.adjustBalance({
      userId,
      walletType: payload.walletType,
      changeMethod: payload.changeMethod,
      amount: payload.amount,
      sourceType: "admin_action",
      requestBatchId: payload.requestBatchId,
      reason: payload.reason,
      ...resolveAdminAdjustReason(payload),
      meta: mergedMeta,
    });

    return result;
  },
);
