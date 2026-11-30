// src/domains/core/auth/services/server/sendEmailChangeLink.ts

import { message as emailChangeMessage } from "@/domains/core/auth/plugs/messages/emailChange";
import { sendMailMessage } from "@/domains/core/auth/services/server/sendMailMessage";
import { DomainError } from "@/lib/errors";

import { getAuthOperations, rethrowIfNotConfigured } from "./authPort";

export type SendEmailChangeLinkParams = {
  /** 現在のメールアドレス */
  currentEmail: string;
  /** 新しいメールアドレス */
  newEmail: string;
  /** リダイレクト先のオリジン（例: https://example.com） */
  origin: string;
};

/**
 * Firebase が生成した URL から oobCode を抽出します。
 */
function extractOobCode(firebaseUrl: string): string {
  const url = new URL(firebaseUrl);
  const oobCode = url.searchParams.get("oobCode");

  if (!oobCode) {
    throw new DomainError("Firebase URLからoobCodeを抽出できませんでした", { status: 500 });
  }

  return oobCode;
}

/**
 * 口 auth でメールアドレス変更リンクを生成し、連絡 auth.emailChange を送る口(messagingService.sendMessage)で新しいアドレスへ送ります。
 * Firebase のデフォルトアクションページ（英語）をスキップし、アプリのページに直接飛ばします。
 */
export async function sendEmailChangeLink({
  currentEmail,
  newEmail,
  origin,
}: SendEmailChangeLinkParams): Promise<void> {
  const auth = getAuthOperations();
  const baseOrigin = origin.replace(/\/$/, "");

  let firebaseGeneratedUrl: string;

  // 新しいメールアドレスが既に提供元に存在するか確認(読めないときは今までどおり未使用として進む)
  let existing: Awaited<ReturnType<typeof auth.findAccountByEmail>> = null;
  try {
    existing = await auth.findAccountByEmail(newEmail);
  } catch (error) {
    rethrowIfNotConfigured(error);
  }
  if (existing) {
    throw new DomainError("このメールアドレスは既に使用されています", { status: 409 });
  }

  // メールアドレス変更リンクを生成
  try {
    firebaseGeneratedUrl = await auth.createEmailLink({
      kind: "changeEmail",
      email: currentEmail,
      newEmail,
      continueUrl: `${baseOrigin}/email/verify`,
    });
  } catch (error) {
    rethrowIfNotConfigured(error);
    const reason = error instanceof Error ? error.message : String(error);
    throw new DomainError(
      `メールアドレス変更リンクの生成に失敗しました: ${reason}`,
      { status: 500 },
    );
  }

  // Firebase のアクションページをスキップし、アプリに直接飛ばす URL を生成
  const oobCode = extractOobCode(firebaseGeneratedUrl);
  const verificationUrl = `${baseOrigin}/email/verify?oobCode=${encodeURIComponent(oobCode)}`;

  try {
    // 新しいメールアドレス宛に送信
    await sendMailMessage(emailChangeMessage, newEmail, { verificationUrl, newEmail });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new DomainError(
      `確認メールの送信に失敗しました: ${reason}`,
      { status: 500 },
    );
  }
}
