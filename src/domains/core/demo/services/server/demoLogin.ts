// src/domains/core/demo/services/server/demoLogin.ts

import type { SessionUser } from "@/domains/core/auth/entities/session";
import { userService } from "@/domains/core/user/services/server/userService";
// デモ利用者の行を作るのは user(users への書き込み・状態の履歴・名前の規則は user の持ち物。D124)
// 作った後の節目 created(via demo)は user の書き手が走らせる(点 userLifecycle)
import { createGuestDemoUser } from "@/domains/core/user/services/server/creation/createGuestDemoUser";
import { trustSystemIdentity } from "@/domains/core/auth/services/server/identity";
import { issueBoundSessionToken } from "@/domains/core/auth/services/server/session/establishSession";
import { demoSessionMaxAgeSeconds } from "@/domains/core/auth/services/server/session/sessionToken";

export type DemoLoginInput = {
  demoUserId?: string | null;
  ip?: string;
};

export type DemoLoginResult = {
  user: SessionUser;
  demoUserId: string;
  isNewUser: boolean;
  session: {
    token: string;
    expiresAt: Date;
    maxAge: number;
  };
};

/**
 * デモユーザーでのログイン処理。
 * demoUserId が指定されていればそのユーザーでログイン、なければ新規作成。
 */
export async function demoLogin(input: DemoLoginInput = {}): Promise<DemoLoginResult> {
  const { demoUserId, ip } = input;

  let user;
  let isNewUser = false;

  if (demoUserId) {
    // 既存ユーザーを検索
    user = await userService.get(demoUserId);

    // 見つからない、または無効な場合は新規作成
    if (!user || !user.isDemo || user.status !== "active") {
      user = null;
    }
  }

  // ユーザーが取得できなかった場合は新規作成
  if (!user) {
    user = await createGuestDemoUser();
    isNewUser = true;
  }

  // 最終認証日時を更新
  await userService.updateLastAuthenticated(user.id, { ip });

  // セッションに格納する情報を組み立ててトークンを署名する(デモユーザーは短いセッション時間)。establishSession と同じ部品
  // システムが信頼する道(身元の証しが無い: 時刻・手段・身元とも無い = 段上げの条件を満たさない)
  const { sessionUser, token, expiresAt, maxAge } = await issueBoundSessionToken(trustSystemIdentity(user, { reason: "demo" }), {
    maxAge: demoSessionMaxAgeSeconds(),
  });

  return {
    user: sessionUser,
    demoUserId: user.id,
    isNewUser,
    session: {
      token,
      expiresAt,
      maxAge,
    },
  };
}
