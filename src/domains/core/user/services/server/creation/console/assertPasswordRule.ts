// src/domains/core/user/services/server/creation/console/assertPasswordRule.ts
// 管理画面の作り手(createAdmin・createGeneralUser・createDemoUser)のパスワードの確かめ。
// 決まりは lib passwordHash の passwordRuleSchema(登録・再設定・管理者の設定と同じ)。値は変えない

import { DomainError } from "@/lib/errors";
import { PASSWORD_REQUIRED_MESSAGE, passwordRuleSchema } from "@/lib/passwordHash";

/** 決まりに合わなければ 400。利用者を読む前・提供元を呼ぶ前に呼ぶ */
export function assertPasswordRule(password: string | null | undefined): void {
  if (!password) throw new DomainError(PASSWORD_REQUIRED_MESSAGE, { status: 400 });
  const checked = passwordRuleSchema.safeParse(password);
  if (!checked.success) {
    throw new DomainError(checked.error.errors[0]?.message ?? "パスワードの形式が正しくありません", { status: 400 });
  }
}
