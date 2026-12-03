// src/app/api/admin/user/[userId]/credentials/route.ts
// 管理者が見る利用者の資格の要約(管理のユーザー管理モーダルの認証・状態のタブ)。読み替えは auth の getAdminCredentialSummary(ロックの状態つき)

import { getAdminCredentialSummary } from "@/domains/core/auth/services/server/credentialSummary";
import { DomainError } from "@/lib/errors";
import { createApiRoute } from "@/wiring/apiRoute";

type RouteParams = { userId: string };

export const GET = createApiRoute<RouteParams>(
  {
    operation: "GET /api/admin/user/[userId]/credentials",
    operationType: "read",
    access: { roleCategories: ["admin"] },
  },
  async (_req, { params }) => {
    const { userId } = await params;
    const summary = await getAdminCredentialSummary(userId);
    if (!summary) throw new DomainError("ユーザーが見つかりません", { status: 404 });
    return summary;
  },
);
