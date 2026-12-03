// src/domains/core/auth/hooks/passwordReset/formEntities.ts
// パスワードの再設定の form の入力。送る画面 = email 1 項目 / 着地の画面 = 新しいパスワードと確認(パスワードの決まりは本登録と同じ passwordRuleSchema)。
// 内部ファイル: 公開の入口は hooks/useForgotPassword・hooks/useResetPassword

import { z } from "zod";

import { passwordRuleSchema } from "@/lib/passwordHash/rule";

export const ForgotFormSchema = z.object({
  email: z
    .string({ required_error: "メールアドレスを入力してください" })
    .trim()
    .min(1, { message: "メールアドレスを入力してください" })
    .email({ message: "メールアドレスの形式が正しくありません" }),
});

export type ForgotFormValues = z.infer<typeof ForgotFormSchema>;

export const ForgotDefaultValues: ForgotFormValues = { email: "" };

export const ResetFormSchema = z
  .object({
    password: passwordRuleSchema,
    passwordConfirmation: z.string({ required_error: "確認用のパスワードを入力してください" }).min(1, { message: "確認用のパスワードを入力してください" }),
  })
  .refine((value) => value.password === value.passwordConfirmation, { message: "パスワードが一致しません", path: ["passwordConfirmation"] });

export type ResetFormValues = z.infer<typeof ResetFormSchema>;

export const ResetDefaultValues: ResetFormValues = { password: "", passwordConfirmation: "" };
