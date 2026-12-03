// src/domains/core/user/services/server/helpers/assertEmailAvailability.ts
// 管理画面の作成で、そのメールの行がどこにも無いことを確かめる(1 メール 1 アカウント、D73: 種類・状態・論理削除を問わない)。
// 書いた時のぶつかりは作り手が withEmailUnique で同じ 409 にする(./emailMatch.ts)

import { DomainError } from "@/lib/errors";
import { normalizeEmail } from "@/utils/normalizeEmail";

import { assertEmailFree } from "./emailMatch";

export type AssertEmailAvailabilityParams = {
  email: string;
  errorMessage?: string;
};

/** そのメールの行(論理削除済みも)が無いことを確かめ、正規化したメールを返す */
export async function assertEmailAvailability({ email, errorMessage }: AssertEmailAvailabilityParams): Promise<string> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    throw new DomainError("メールアドレスを入力してください", { status: 400 });
  }
  await assertEmailFree(normalizedEmail, { message: errorMessage });
  return normalizedEmail;
}
