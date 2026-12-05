// src/app/api/auth/password/reset/route.ts
//
// パスワードの再設定(auth.reset の completePasswordReset、D80)。再設定のリンクの『続ける』の後の画面が新しいパスワードと送る POST だけが
// リンクを使い切る(GET では使わない、D65)。本文 { token, password }。応答:
// - 200 { destination, requiresReactivation } + セッションの Cookie(全セッションを失効させた後、今の端末に出し直す)
// - 400 { message, code: "link_invalid" }(無い・使用済み・期限切れ)・入力の誤り / 404 account_not_found(送った後にパスワードを持たなくなった・スイッチ authConfig.userEmailPassword が切の一般の利用者)
// - 403(退会・停止などセッションを出せない状態。establishSession の判断)

import { NextResponse } from "next/server";

import { completePasswordReset } from "@/domains/core/auth/services/server/reset";
import { getClientIp } from "@/lib/request";
import { createApiRoute } from "@/wiring/apiRoute";

export const POST = createApiRoute(
  {
    operation: "POST /api/auth/password/reset",
    operationType: "write",
    access: "public",
    skipForDemo: true,
    rateLimit: "passwordReset",
  },
  async (req) => {
    const body = await req.json().catch(() => ({}));
    const ip = await getClientIp();
    // establishSession が置くセッションの Cookie の運び手(本文の応答へヘッダーごと引き継ぐ。ここでは Cookie を書かない)
    const cookieCarrier = new NextResponse(null);
    const result = await completePasswordReset({ body, cookies: cookieCarrier.cookies, ip: ip ?? undefined });
    return NextResponse.json(
      { destination: result.destination, requiresReactivation: result.requiresReactivation },
      { headers: cookieCarrier.headers },
    );
  },
);
