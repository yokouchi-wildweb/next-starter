// src/app/api/auth/password/forgot/route.ts
//
// 『パスワードを忘れた』: 再設定のリンクを送る(auth.reset の requestPasswordReset、D79)。本文 { email, destination? }。応答:
// - 200 { status: "sent" }
// - 404 { message: 『このメールアドレスのアカウントはありません』, code: "account_not_found" }(パスワードを持つアカウントが無い。外部ログインだけの人も、スイッチ authConfig.userEmailPassword が切の一般の利用者も同じ: 送らない)
// - 宛先ごとの回数は 429 { message, code: "link_email_limited" }(送り直しの間は無い、D139)
// 回数の制限は新規登録と同じ(IP ごと = ルートの rateLimit signupEmail、宛先ごと = リンクの perEmail)

import { NextResponse } from "next/server";
import { z } from "zod";

import { requestPasswordReset } from "@/domains/core/auth/services/server/reset";
import { recordSignupFailure, signupRejectionRecorder } from "@/domains/core/auth/services/server/signupAudit";
import { createApiRoute } from "@/wiring/apiRoute";

const RequestSchema = z.object({
  email: z.string().trim().email("有効なメールアドレスを入力してください"),
  destination: z.string().max(2048).nullish(),
});

export const POST = createApiRoute(
  {
    operation: "POST /api/auth/password/forgot",
    operationType: "write",
    access: "public",
    skipForDemo: true,
    rateLimit: "signupEmail",
    onRejected: signupRejectionRecorder("password_reset"),
  },
  async (req) => {
    const parsed = RequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      await recordSignupFailure({ flow: "password_reset", reason: "invalid_email", email: null });
      return NextResponse.json({ message: parsed.error.errors[0]?.message ?? "メールアドレスが不正です" }, { status: 400 });
    }
    await requestPasswordReset({ email: parsed.data.email, destination: parsed.data.destination ?? null });
    return { status: "sent" as const };
  },
);
