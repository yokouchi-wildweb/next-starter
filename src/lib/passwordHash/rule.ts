// src/lib/passwordHash/rule.ts
//
// パスワードの決まり(1 か所): 8 文字以上・128 文字以内・先頭と末尾に空白を置かない(間の空白はそのまま)。
// 値は削らずに検査だけする = 登録・再設定・管理者の設定・ログインが同じバイト列を見る(前は管理者の設定だけ trim していた)。
// client からも読める(node の crypto を使わない)。読み手: auth の PasswordSchema・user の localPassword・管理画面の作成フォーム

import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_REQUIRED_MESSAGE = "パスワードを入力してください";
export const PASSWORD_SURROUNDING_SPACE_MESSAGE = "パスワードの先頭と末尾に空白は使えません";

/** 先頭と末尾に空白(全角の空白・改行を含む)が無い */
export function hasNoSurroundingSpace(value: string): boolean {
  return value.trim() === value;
}

/** パスワードの決まりの zod の形(値は変えない) */
export const passwordRuleSchema = z
  .string({ required_error: PASSWORD_REQUIRED_MESSAGE, invalid_type_error: PASSWORD_REQUIRED_MESSAGE })
  .min(PASSWORD_MIN_LENGTH, { message: `パスワードは${PASSWORD_MIN_LENGTH}文字以上で入力してください` })
  .max(PASSWORD_MAX_LENGTH, { message: `パスワードは${PASSWORD_MAX_LENGTH}文字以内で入力してください` })
  .refine(hasNoSurroundingSpace, { message: PASSWORD_SURROUNDING_SPACE_MESSAGE });
