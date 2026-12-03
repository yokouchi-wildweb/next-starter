// src/domains/core/auth/services/server/verifyCurrentUserPassword.ts

import { verifyPassword } from "@/lib/passwordHash/server";
import { userService } from "@/domains/core/user/services/server/userService";
import { DomainError } from "@/lib/errors";

import { localCredentialOf } from "./identity/identityReads";

/**
 * 現在ログイン中のユーザーのパスワードを検証する
 * 自前の資格(身元 "local" の auth_password_credentials のハッシュ)を持つユーザーのみ対応(02-6: users.local_password は読まない)
 *
 * @param userId - 検証対象のユーザーID
 * @param password - 検証するパスワード（平文）
 * @returns パスワードが正しければtrue
 * @throws DomainError - ユーザーが存在しない、削除済み、または自前の資格を持たない場合
 */
export async function verifyCurrentUserPassword(
  userId: string,
  password: string,
): Promise<boolean> {
  // ユーザーを取得（論理削除されたユーザーも含む）
  const user = await userService.findByIdWithSecrets(userId);

  if (!user) {
    throw new DomainError(`ユーザーが見つかりません (ID: ${userId})`, { status: 404 });
  }

  // 論理削除されている場合はエラー
  if (user.deletedAt) {
    throw new DomainError("このユーザーは削除されています", { status: 403 });
  }

  // 自前の資格(ハッシュ)を持たない場合はエラー
  const local = await localCredentialOf(userId);
  const hash = local?.credential?.hash;
  if (!hash) {
    throw new DomainError("このユーザーはパスワード認証に対応していません", {
      status: 400,
    });
  }

  // パスワードを検証
  return verifyPassword(password, hash);
}
