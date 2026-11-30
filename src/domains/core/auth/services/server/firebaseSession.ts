// src/domains/auth/services/server/firebaseSession.ts

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { PreRegistrationSchema } from "@/domains/core/auth/entities/schema";
import type { SessionUser } from "@/domains/core/auth/entities/session";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { userService } from "@/domains/core/user/services/server/userService";
import { getPublicColumns } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import type { VerifiedCredential } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";
import { SESSION_DEFAULT_MAX_AGE_SECONDS } from "@/lib/jwt";

import { getAuthOperations, rethrowIfNotConfigured } from "./authPort";
import { assertAuthenticatedAfterInvalidation } from "./session/invalidationBoundary";
import { assertSessionStatus, carriedOfVerifiedCredential, issueSessionToken } from "./session/sessionToken";

export type FirebaseSessionInput = z.infer<typeof FirebaseSessionSchema>;

// Firebase から渡される必要最低限の項目だけを受け付けるスキーマ。
const FirebaseSessionSchema = PreRegistrationSchema.pick({
  providerType: true,
  providerUid: true,
  idToken: true,
}).extend({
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
 */
export async function createFirebaseSession(input: unknown): Promise<FirebaseSessionResult> {
  // 受け取ったリクエストを検証し、不足や余計な値が含まれていないか確認する。
  const parsed = FirebaseSessionSchema.safeParse(input);

  if (!parsed.success) {
    throw new DomainError("ログイン情報が正しくありません", { status: 400 });
  }

  // プロバイダー識別子と Firebase ID トークンを抽出する。
  const { providerType, providerUid, idToken, ip } = parsed.data;

  let verified: VerifiedCredential;
  try {
    // ID トークンを口 auth で検証する(署名・有効期限。失効済み・無効化されたアカウントのトークンも拒む)。
    verified = await getAuthOperations().verifyCredential({ kind: "idToken", token: idToken });
  } catch (error) {
    rethrowIfNotConfigured(error);
    console.error("Failed to verify ID token in createFirebaseSession", error);
    throw new DomainError("認証情報の検証に失敗しました", { status: 401 });
  }

  // 検証結果に UID が含まれているかを確認し、不足時は不正リクエストとみなす。
  if (!verified.accountId) {
    throw new DomainError("プロバイダー UID を特定できませんでした", { status: 400 });
  }

  // リクエストで指定した UID と検証結果が一致するかを確認する。
  if (verified.accountId !== providerUid) {
    throw new DomainError("認証情報が一致しません", { status: 400 });
  }

  // プロバイダー種別と UID をもとに既存ユーザーを検索する。
  const [user] = await db
    .select(getPublicColumns(UserTable))
    .from(UserTable)
    .where(and(eq(UserTable.providerType, providerType), eq(UserTable.providerUid, providerUid)))
    .limit(1);

  // 登録済みユーザーが存在しない場合は 404 を返す。
  if (!user) {
    throw new DomainError("ユーザー情報が見つかりません", { status: 404 });
  }

  // 全セッション失効の境目より前に認証した Firebase のセッションからは、新しいセッションを出さない
  // (Firebase の取り消しが失敗していても止める。./session/invalidationBoundary.ts)
  assertAuthenticatedAfterInvalidation({ auth_time: verified.authTime ?? undefined }, user);

  // 状態の分岐(security_locked・pending・withdrawn は 403。inactive は復帰フラグを立ててセッション発行、
  // suspended・banned はセッション発行後に /restricted へ誘導)。establishSession と同じ部品
  const { requiresReactivation } = assertSessionStatus(user);

  // 最終ログインを更新する(ログインの記録 user_login_events と、成功によるロックアウトの数の解除も。他のログインと同じ)
  await userService.updateLastAuthenticated(user.id, { ip });

  // セッションで扱うユーザー情報を組み立ててトークンを署名する(通常の maxAge)
  // 運ぶ値 = 照合した ID トークンの時刻・手段(sign_in_provider)・身元(iss と uid)
  const { sessionUser, token, expiresAt, maxAge } = await issueSessionToken(user, carriedOfVerifiedCredential(verified), {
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
