// src/app/api/admin/user/[userId]/password/route.ts
// 管理者が利用者のパスワードを設定する(保存先の振り分け・セッション失効は auth の setAccountPassword)

import { NextResponse } from "next/server";
import { z } from "zod";

import { setAccountPassword } from "@/domains/core/auth/services/server/setAccountPassword";
import { createApiRoute } from "@/wiring/apiRoute";

const SetPasswordPayloadSchema = z.object({
  password: z.string({ required_error: "パスワードを入力してください", invalid_type_error: "パスワードを入力してください" }),
});

type RouteParams = { userId: string };

export const POST = createApiRoute<RouteParams>(
  {
    operation: "POST /api/admin/user/[userId]/password",
    operationType: "write",
    // skipForDemo は省略(write はデモで自動で飛ばす: デモの管理者は他人のパスワードを変えない。今までの汎用 PUT と同じ)
    access: { roleCategories: ["admin"] },
  },
  async (req, { params }) => {
    const { userId } = await params;

    const parsed = SetPasswordPayloadSchema.safeParse(await req.json());
    if (!parsed.success) {
      const errorMessage = parsed.error.errors[0]?.message ?? "入力値が不正です。";
      return NextResponse.json({ message: errorMessage }, { status: 400 });
    }

    await setAccountPassword(userId, parsed.data.password);
    return NextResponse.json({ ok: true });
  },
);
