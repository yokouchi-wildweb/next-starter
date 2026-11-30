// src/domains/core/auth/services/server/session/refreshSessionForUser.ts
//
// 状態を変えた後(休会からの復帰など)に、変えた後の DB の行でセッションを出し直す auth の口。route は行を渡すだけで、
// セッションの利用者の組み立て(今の列の provider_type・provider_uid を含む。K3 まで)と運ぶ値の写しはここが持つ。
// - 運ぶ値: 検証した旧トークンの値をそのまま写す(getSessionCarried。無ければ強さ不明、時刻・手段を作らない)
// - 署名と Cookie: refreshSession(./token.ts)。token.ts は getSessionUser.ts を読めない(循環)ので、両方を読むのはこのファイル

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { UNKNOWN_CARRIED } from "@/domains/core/auth/entities/session";
import type { User } from "@/domains/core/user/entities";

import { getSessionCarried } from "./getSessionUser";
import { refreshSession } from "./token";

/** 変えた後の行でセッションを出し直す(新しい期限を返す) */
export async function refreshSessionForUser(
  cookiesStore: ResponseCookies,
  user: Pick<User, "id" | "role" | "status" | "isDemo" | "providerType" | "providerUid" | "name">,
): Promise<{ expiresAt: Date }> {
  const carried = (await getSessionCarried()) ?? UNKNOWN_CARRIED;
  return refreshSession(cookiesStore, {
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
}
