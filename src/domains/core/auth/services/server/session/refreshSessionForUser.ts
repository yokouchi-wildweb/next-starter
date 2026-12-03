// src/domains/core/auth/services/server/session/refreshSessionForUser.ts
//
// 状態を変えた後(休会からの復帰など)に、変えた後の DB の行でセッションを出し直す auth の口。route は行を渡すだけで、
// セッションの利用者の組み立てと運ぶ値の写しはここが持つ(セッションは古い列 provider_type・provider_uid を運ばない)。
// - 運ぶ値: 検証した旧トークンの値をそのまま写す(getSessionCarried。無ければ 401、時刻・手段を作らない)
// - 署名と Cookie: refreshSession(./token.ts)。token.ts は getSessionUser.ts を読めない(循環)ので、両方を読むのはこのファイル

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import type { User } from "@/domains/core/user/entities";
import { DomainError } from "@/lib/errors";

import { getSessionCarried } from "./getSessionUser";
import { refreshSession } from "./token";

/** 変えた後の行でセッションを出し直す(新しい期限を返す) */
export async function refreshSessionForUser(
  cookiesStore: ResponseCookies,
  user: Pick<User, "id" | "role" | "status" | "isDemo" | "name">,
): Promise<{ expiresAt: Date }> {
  const carried = await getSessionCarried();
  // 検証できるセッションが無い = 運ぶ値を作らない(D105: 時刻・手段の無いトークンは出さない)
  if (!carried) throw new DomainError("セッションが見つかりません。ログインし直してください", { status: 401 });
  return refreshSession(cookiesStore, {
    carried,
    user: {
      userId: user.id,
      role: user.role,
      status: user.status,
      isDemo: user.isDemo,
      name: user.name,
    },
  });
}
