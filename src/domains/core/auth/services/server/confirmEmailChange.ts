// src/domains/core/auth/services/server/confirmEmailChange.ts
//
// Firebase Auth 側で更新されたメールアドレスを DB に同期する(POST /api/me/email/confirm の本体)。
// auth ↔ users の同期経路(core の資産)。提供元のアカウントは身元の表(providerAccountOf、02-6)で引き、口 auth(./authPort)で読む。

import { userService } from "@/domains/core/user/services/server/userService";
import { DomainError } from "@/lib/errors";

import { getAuthOperations } from "./authPort";
import { providerAccountOf } from "./identity/identityReads";

/** 本人(userId)の Firebase Auth の最新メールアドレスを読み、DB と違えば更新する */
export async function confirmEmailChange(userId: string): Promise<{ success: true; email: string }> {
  const currentUser = await userService.get(userId);
  if (!currentUser) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }

  const account = await providerAccountOf(userId);
  if (!account) {
    throw new DomainError("Firebase ユーザー情報が見つかりません", { status: 400 });
  }

  // 提供元の最新のメールアドレスを取得(アカウントが無いのは今までどおり 500 の扱い)
  const firebaseUser = await getAuthOperations().getAccount(account.subject);
  if (!firebaseUser) {
    throw new DomainError("提供元のユーザー情報を取得できませんでした", { status: 500 });
  }

  const newEmail = firebaseUser.email;
  if (!newEmail) {
    throw new DomainError("Firebase Authにメールアドレスが設定されていません", { status: 400 });
  }

  // DBのメールアドレスを更新
  if (currentUser.email !== newEmail) {
    await userService.update(userId, { email: newEmail });
  }

  return { success: true, email: newEmail };
}
