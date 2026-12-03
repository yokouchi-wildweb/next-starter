// src/app/api/auth/links/email-change/route.ts
//
// メールアドレスの変更・登録のリンクの『続ける』(D65: 開いただけでは使わず、着地の画面 /auth/continue?k=email_change のボタンの POST だけが使い切る)。
// セッションは要らない(リンクが本人を運ぶ。別のブラウザ・メールのアプリで開いてもよい)。セッションは出し直さない(JWT はメールを持たない)。
// 門番は付けない(auth は常設、新規登録が閉じていても使う)。本体: auth services/server/account confirmEmailChange
// (資格の操作の 3 段で提供元のログインの名前 → users.email、古いアドレスへ auth.emailChanged)。
// 応答 200 { next: 行き先, email } / 無い・使用済み・期限切れ 400 { code: "link_invalid" } / ほかの利用者が持つ 409 { code: "email_taken" }

import { NextResponse } from "next/server";
import { z } from "zod";

import { confirmEmailChange } from "@/domains/core/auth/services/server/account";
import { getClientIp } from "@/lib/request";
import { createApiRoute } from "@/wiring/apiRoute";

const RequestSchema = z.object({ token: z.string().min(1).max(512) });

export const POST = createApiRoute(
  {
    operation: "POST /api/auth/links/email-change",
    operationType: "write",
    access: "public",
    skipForDemo: true,
    rateLimit: "signupEmail",
  },
  async (req) => {
    const parsed = RequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ message: "リンクが不正です", code: "link_invalid" }, { status: 400 });
    }
    const { email, destination } = await confirmEmailChange({ token: parsed.data.token, ip: await getClientIp() });
    return { next: destination, email };
  },
);
