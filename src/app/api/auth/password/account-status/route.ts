// src/app/api/auth/password/account-status/route.ts
//
// メール + パスワードのログインを断られた理由(D82: 分けて出す)。選んだ実装(Firebase など)のパスワードをクライアントで確かめて断られた後に
// 画面が聞く(自前のパスワードのログインは POST /api/auth/local/login が code を返す)。本文 { email }。
// 200 { code: "account_not_found" | "wrong_password", message }。回数の制限は新規登録・再設定のリンクと同じ(rateLimit signupEmail)

import { NextResponse } from "next/server";
import { z } from "zod";

import { authConfig } from "@/domains/auth/config";
import { accountStatusOf } from "@/domains/core/auth/services/server/reset";
import { createApiRoute } from "@/wiring/apiRoute";

const RequestSchema = z.object({ email: z.string().trim().email("有効なメールアドレスを入力してください") });

export const POST = createApiRoute(
  {
    operation: "POST /api/auth/password/account-status",
    // ログインは通常のメンテナンス中も通るので、断られた理由の問い合わせも通す（止めると理由でなく一般の失敗の文になる）
    maintenance: "pass",
    operationType: "read",
    access: "public",
    skipForDemo: true,
    rateLimit: "signupEmail",
  },
  async (req) => {
    const parsed = RequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.errors[0]?.message ?? "メールアドレスが不正です" }, { status: 400 });
    }
    const code = await accountStatusOf(parsed.data.email);
    return { code, message: authConfig.login.texts.failures[code] };
  },
);
