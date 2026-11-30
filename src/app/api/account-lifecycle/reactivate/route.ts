// src/app/api/account-lifecycle/reactivate/route.ts

import { NextResponse } from "next/server";

import { createApiRoute } from "@/wiring/apiRoute";
import { UNKNOWN_CARRIED } from "@/domains/core/auth/entities/session";
import { getSessionCarried } from "@/domains/core/auth/services/server/session/getSessionUser";
import { refreshSession } from "@/domains/core/auth/services/server/session/token";
import { reactivate } from "@/domains/core/accountLifecycle/services/server/reactivate";

export const POST = createApiRoute(
  {
    operation: "POST /api/account-lifecycle/reactivate",
    operationType: "write",
    access: "authenticated",
    // 再有効化は休会中の本人の手続き。休会中だけを通す（他の status は 403）
    allowStatuses: ["inactive"],
    skipForDemo: false,
  },
  async (_req, { user: sessionUser }) => {
    const { user } = await reactivate(sessionUser.userId);

    // 更新後のユーザー情報でセッションCookieを再発行(運ぶ値は今のセッションの値をそのまま写す)
    const response = NextResponse.json({ success: true });
    const carried = (await getSessionCarried()) ?? UNKNOWN_CARRIED;
    await refreshSession(response.cookies, {
      carried,
      user: {
        userId: user.id,
        role: user.role,
        status: user.status,
        isDemo: user.isDemo,
        providerType: user.providerType,
        providerUid: user.providerUid,
        name: user.name,
      },
    });

    return response;
  },
);
