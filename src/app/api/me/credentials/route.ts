// src/app/api/me/credentials/route.ts
// 本人の資格の要約(パスワードを持つか・使える方法・マイページで変えられるか)。読み替えは auth の getCredentialSummary

import { getCredentialSummary } from "@/domains/core/auth/services/server/credentialSummary";
import { DomainError } from "@/lib/errors";
import { createMeRoute } from "@/wiring/apiRoute";

export const GET = createMeRoute(
  {
    operation: "GET /api/me/credentials",
    operationType: "read",
  },
  async (_req, { user }) => {
    const summary = await getCredentialSummary(user.userId);
    if (!summary) throw new DomainError("ユーザーが見つかりません", { status: 404 });
    return summary;
  },
);
