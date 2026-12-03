// src/domains/core/auth/hooks/account/formEntities.ts
// マイページのメールの変更・登録とパスワードの設定・変更の form の入力(パスワードの決まりは本登録・再設定と同じ passwordRuleSchema)。
// 内部ファイル: 公開の入口は hooks/useEmailChange・useSetOwnPassword・useChangeOwnPassword

import { z } from "zod";

import { passwordRuleSchema } from "@/lib/passwordHash/rule";

export const EmailFormSchema = z.object({
  email: z
    .string({ required_error: "メールアドレスを入力してください" })
    .trim()
    .min(1, { message: "メールアドレスを入力してください" })
    .email({ message: "メールアドレスの形式が正しくありません" }),
});

export type EmailFormValues = z.infer<typeof EmailFormSchema>;

export const EmailDefaultValues: EmailFormValues = { email: "" };

const confirmationSchema = z
  .string({ required_error: "確認用のパスワードを入力してください" })
  .min(1, { message: "確認用のパスワードを入力してください" });

export const SetPasswordFormSchema = z
  .object({ password: passwordRuleSchema, passwordConfirmation: confirmationSchema })
  .refine((value) => value.password === value.passwordConfirmation, { message: "パスワードが一致しません", path: ["passwordConfirmation"] });

export type SetPasswordFormValues = z.infer<typeof SetPasswordFormSchema>;

export const SetPasswordDefaultValues: SetPasswordFormValues = { password: "", passwordConfirmation: "" };

export const ChangePasswordFormSchema = z
  .object({
    currentPassword: z.string({ required_error: "今のパスワードを入力してください" }).min(1, { message: "今のパスワードを入力してください" }),
    newPassword: passwordRuleSchema,
    newPasswordConfirmation: confirmationSchema,
  })
  .refine((value) => value.newPassword === value.newPasswordConfirmation, {
    message: "パスワードが一致しません",
    path: ["newPasswordConfirmation"],
  });

export type ChangePasswordFormValues = z.infer<typeof ChangePasswordFormSchema>;

export const ChangePasswordDefaultValues: ChangePasswordFormValues = { currentPassword: "", newPassword: "", newPasswordConfirmation: "" };
