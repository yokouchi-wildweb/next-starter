// src/domains/auth/services/server/preRegistration.ts

import type { z } from "zod";

import { USER_REGISTERED_STATUSES } from "@/domains/core/user/constants";
import { PreRegistrationSchema } from "@/domains/core/auth/entities/schema";
import type { User } from "@/domains/core/user/entities";
import { preRegisterFromAuth } from "@/domains/core/user/services/server/registration";
import { DomainError } from "@/lib/errors";
import type { VerifiedCredential } from "@/lib/authBackend/server";

import { getAuthOperations, rethrowIfNotConfigured } from "./authPort";
import { bindVerifiedIdentity } from "./identity";
import { linkLoginIdentityNow } from "./identity/linkLoginIdentity";

export type PreRegistrationInput = z.infer<typeof PreRegistrationSchema>;

export type PreRegistrationResult = {
  user: User;
};

export async function preRegister(input: unknown): Promise<PreRegistrationResult> {
  const parsedInput = PreRegistrationSchema.safeParse(input);

  if (!parsedInput.success) {
    throw new DomainError("登録に必要な情報が不足しています。", { status: 400 });
  }

  const { providerType, providerUid, idToken, email } = parsedInput.data;
  // IPアドレスはスキーマ外で渡される
  const ip = (input as { ip?: string })?.ip;
  const emailFromRequest = email ?? undefined;

  let decoded: VerifiedCredential;
  try {
    // 口 auth で検証する(失効済み・無効化されたアカウントのトークンも拒む)。
    decoded = await getAuthOperations().verifyCredential({ kind: "idToken", token: idToken });
  } catch (error) {
    rethrowIfNotConfigured(error);
    console.error("Failed to verify ID token in preRegister", error);
    throw new DomainError("認証情報の検証に失敗しました", { status: 401 });
  }

  if (!decoded.accountId) {
    throw new DomainError("プロバイダー UID を特定できませんでした", { status: 400 });
  }

  if (decoded.accountId !== providerUid) {
    throw new DomainError("認証情報が一致しません", { status: 400 });
  }

  const emailFromToken = typeof decoded.email === "string" ? decoded.email.trim() : null;

  if (
    emailFromRequest &&
    emailFromToken &&
    emailFromRequest.toLowerCase() !== emailFromToken.toLowerCase()
  ) {
    throw new DomainError("メールアドレスが一致しません", { status: 400 });
  }

  // 確かめた身元を利用者に結ぶ(居なければ null = 新しく仮登録)。居れば全セッション失効の境目より前の認証を 401 で拒む
  // (セッションは出さないが、ほかの道と同じ比べ。./identity/bindVerifiedIdentity.ts)
  const existingUser = (await bindVerifiedIdentity(decoded))?.user ?? null;

  if (existingUser && USER_REGISTERED_STATUSES.includes(existingUser.status)) {
    throw new DomainError("このアカウントはすでに登録済みです", { status: 409 });
  }

  // ユーザー仮登録処理を user ドメインに委譲
  const { user } = await preRegisterFromAuth({
    providerType,
    providerUid,
    email: emailFromRequest ?? null,
    existingUser,
    ip,
  });
  // 確かめた身元(照合したトークンの iss と uid)の行と用途 login の許可(02-5: 以後のログインは身元の表で引く。在れば何もしない)
  await linkLoginIdentityNow({ userId: user.id, issuer: decoded.issuer, subject: decoded.accountId });

  return { user };
}
