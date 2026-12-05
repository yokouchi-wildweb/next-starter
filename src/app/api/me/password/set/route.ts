// src/app/api/me/password/set/route.ts
//
// 外部ログインだけの人がパスワードを足す(auth.account の setOwnPassword、D89 D101 D111 (d))。本人確認のやり直しは無い(D112)。
// 本文 { password }。応答 200 { ok: true } / 400 入力・email_required(先にメールを登録)/ 403 email_password_closed(スイッチ authConfig.userEmailPassword が切の一般の利用者、管理者は通る)/ 409 password_exists・account_taken。
// 足したら auth.loginAdded(メールのある人へ)。セッションは触らない

import { NextResponse } from "next/server";
import { z } from "zod";

import { setOwnPassword } from "@/domains/core/auth/services/server/account";
import { createMeRoute } from "@/wiring/apiRoute";

const RequestSchema = z.object({ password: z.string() });

export const POST = createMeRoute(
  {
    operation: "POST /api/me/password/set",
    operationType: "write",
  },
  async (req, { user }) => {
    const parsed = RequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ message: "パスワードを入力してください" }, { status: 400 });
    await setOwnPassword({ userId: user.userId, password: parsed.data.password });
    return { ok: true };
  },
);
