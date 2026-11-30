// src/app/api/account-lifecycle/reactivate/route.ts

import { NextResponse } from "next/server";

import { createApiRoute } from "@/wiring/apiRoute";
import { refreshSessionForUser } from "@/domains/core/auth/services/server/session/refreshSessionForUser";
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

    // 更新後の行でセッション Cookie を出し直す(組み立てと運ぶ値の写しは auth の refreshSessionForUser)
    const response = NextResponse.json({ success: true });
    await refreshSessionForUser(response.cookies, user);

    return response;
  },
);
