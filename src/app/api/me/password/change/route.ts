// src/app/api/me/password/change/route.ts
//
// 本人のパスワードを変える(auth.account の changeOwnPassword)。本文 { currentPassword?, currentIdToken?, newPassword }:
// 自前のパスワードの人は currentPassword、選んだ実装(Firebase など)のパスワードの人は画面が今のパスワードで口 authClient からログインし直したトークン
// currentIdToken(5 分以内の認証、持つアカウントと同じ)。新しいパスワードは決まり(passwordRuleSchema)。
// 全セッションを失効させ、今の端末に出し直し、auth.passwordChanged を送る。
// 応答 200 { ok: true } + セッションの Cookie / 400 入力・wrong_password・no_password / 403 email_password_closed(スイッチ authConfig.userEmailPassword が切の一般の利用者、管理者は通る)。IP ごとの回数は rateLimit passwordChange(今のパスワードの当て推量)

import { NextResponse } from "next/server";
import { z } from "zod";

import { changeOwnPassword } from "@/domains/core/auth/services/server/account";
import { getClientIp } from "@/lib/request";
import { createMeRoute } from "@/wiring/apiRoute";

const RequestSchema = z.object({
  currentPassword: z.string().max(1024).nullish(),
  currentIdToken: z.string().max(8192).nullish(),
  newPassword: z.string(),
});

export const POST = createMeRoute(
  {
    operation: "POST /api/me/password/change",
    operationType: "write",
    rateLimit: "passwordChange",
  },
  async (req, { user }) => {
    const parsed = RequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ message: "入力内容が不正です" }, { status: 400 });
    const ip = await getClientIp();
    const response = NextResponse.json({ ok: true });
    await changeOwnPassword({ userId: user.userId, ...parsed.data, cookies: response.cookies, ip: ip ?? undefined });
    return response;
  },
);
