// src/app/api/me/email/change/route.ts
//
// メールアドレスの変更・登録の申し込み(auth.account、D81 D91 (f))。新しいアドレスへ確かめのリンク(kind email_change)を送る。
// 今のアドレスは使い切るまで変わらない。メールの無い利用者の『メールを登録』も同じ道。本体: auth services/server/account requestEmailChange。
// 応答 200 { status: "sent", expiresAt } / 400(形・今と同じ email_unchanged)/ 409 email_taken /
// 429 link_resend_too_soon(details.retryAfterSeconds)・link_email_limited。IP ごとの回数はルートの rateLimit signupEmail

import { NextResponse } from "next/server";
import { z } from "zod";

import { requestEmailChange } from "@/domains/core/auth/services/server/account";
import { createMeRoute } from "@/wiring/apiRoute";

const RequestSchema = z.object({
  email: z.string().trim().email("有効なメールアドレスを入力してください"),
  destination: z.string().max(2048).nullish(),
});

export const POST = createMeRoute(
  {
    operation: "POST /api/me/email/change",
    operationType: "write",
    skipForDemo: true,
    rateLimit: "signupEmail",
  },
  async (req, { user }) => {
    const parsed = RequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.errors[0]?.message ?? "入力値が不正です" }, { status: 400 });
    }
    const { expiresAt } = await requestEmailChange({ userId: user.userId, ...parsed.data });
    return { status: "sent" as const, expiresAt: expiresAt.toISOString() };
  },
);
