// src/domains/core/auth/services/server/firebaseSession.ts

import { z } from "zod";

import { FirebaseSessionRequestSchema } from "@/domains/core/auth/entities/schema";
import type { SessionUser } from "@/domains/core/auth/entities/session";
import { userService } from "@/domains/core/user/services/server/userService";
import type { VerifiedCredential } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";
import { SESSION_DEFAULT_MAX_AGE_SECONDS } from "@/lib/jwt";

import { rethrowIfNotConfigured } from "./authPort";
import { EmailPasswordClosedError, emailPasswordOpenFor } from "./emailPassword";
import { bindVerifiedIdentity } from "./identity";
import { verifyPasswordIdToken } from "./passwordIdToken";
import { issueBoundSessionToken } from "./session/establishSession";
import { assertSessionStatus } from "./session/sessionToken";

export type FirebaseSessionInput = z.infer<typeof FirebaseSessionSchema>;

// 受け付ける項目: ID トークン(と route が足す ip)だけ(身元の申告は受けない、D105)
const FirebaseSessionSchema = FirebaseSessionRequestSchema.extend({
  ip: z.string().optional(),
});

export type FirebaseSessionResult = {
  user: SessionUser;
  session: {
    token: string;
    expiresAt: Date;
    maxAge: number;
  };
  requiresReactivation: boolean;
};

/**
 * Firebase ID トークンを検証し、既存ユーザーのセッションを発行する。
 * 受けるのはメール + パスワードで入った証明(手段 pwd)だけ。ほかの手段・分からない手段は 401 で、利用者を引く前に断る(./passwordIdToken.ts)。
 */
export async function createFirebaseSession(input: unknown): Promise<FirebaseSessionResult> {
  // 受け取ったリクエストを検証し、不足や余計な値が含まれていないか確認する。
  const parsed = FirebaseSessionSchema.safeParse(input);

  if (!parsed.success) {
    throw new DomainError("ログイン情報が正しくありません", { status: 400 });
  }

  // 身元 = 照合したトークンの iss と uid で身元の表 auth_identities を引く(./identity/findByIdentity.ts)
  const { idToken, ip } = parsed.data;

  let verified: VerifiedCredential;
  try {
    // ID トークンを口 auth で検証する(署名・有効期限・手段 pwd。失効済み・無効化されたアカウントのトークンも拒む)。
    verified = await verifyPasswordIdToken(idToken);
  } catch (error) {
    rethrowIfNotConfigured(error);
    console.error("Failed to verify ID token in createFirebaseSession", error);
    throw new DomainError("認証情報の検証に失敗しました", { status: 401 });
  }

  // 検証結果に UID が含まれているかを確認し、不足時は不正リクエストとみなす。
  if (!verified.accountId) {
    throw new DomainError("プロバイダー UID を特定できませんでした", { status: 400 });
  }

  // 確かめた身元を利用者に結ぶ(照合したトークンの iss と UID で引き、全セッション失効の境目より前に認証した Firebase のセッションからは
  // 401 = 新しいセッションを出さない。Firebase の取り消しが失敗していても止める。./identity/bindVerifiedIdentity.ts)
  const identity = await bindVerifiedIdentity(verified);

  // 登録済みユーザーが存在しない場合は 404 を返す。
  if (!identity) {
    throw new DomainError("ユーザー情報が見つかりません", { status: 404 });
  }
  const { user } = identity;

  // 状態の分岐(security_locked・pending・withdrawn は 403。inactive は復帰フラグを立ててセッション発行、
  // suspended・banned はセッション発行後に /restricted へ誘導)。establishSession と同じ部品
  const { requiresReactivation } = assertSessionStatus(user);

  // メール + パスワード(ここへ来るのは手段 pwd だけ)は一般の利用者にスイッチ userEmailPassword が入の時だけ(管理者はいつも。./emailPassword.ts)。断る時は何も書かない
  if (!emailPasswordOpenFor(user.role)) throw new EmailPasswordClosedError();

  // 最終ログインを更新する(ログインの記録 user_login_events と、成功によるロックアウトの数の解除も。他のログインと同じ)
  await userService.updateLastAuthenticated(user.id, { ip });

  // セッションで扱うユーザー情報を組み立ててトークンを署名する(通常の maxAge)
  // 運ぶ値 = 照合した ID トークンの時刻・手段(pwd)・身元(iss と uid)。結んだ身元から(identity が持つ)
  const { sessionUser, token, expiresAt, maxAge } = await issueBoundSessionToken(identity, {
    maxAge: SESSION_DEFAULT_MAX_AGE_SECONDS,
  });

  // 呼び出し元へユーザー情報と新しいセッションを返す。
  return {
    user: sessionUser,
    session: {
      token,
      expiresAt,
      maxAge,
    },
    requiresReactivation,
  };
}
