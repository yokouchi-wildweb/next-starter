// src/domains/core/auth/hooks/registration/emailFormEntities.ts

import { z } from "zod";

import { authConfig } from "@/domains/auth/config";
import { RegistrationSchema } from "@/domains/core/auth/entities";
import { REGISTRATION_DEFAULT_ROLE } from "@/domains/core/auth/constants/registration";
import { passwordRuleSchema } from "@/lib/passwordHash/rule";
import { createProfileDataValidator } from "@/domains/core/userProfile/utils";
import { REGISTRATION_PROFILES } from "./registrationProfiles";

// profileData バリデーション関数
const validateProfileData = createProfileDataValidator(REGISTRATION_PROFILES, "registration");

const emailSchema = z
  .string({
    required_error: "メールアドレスを入力してください",
  })
  .trim()
  .min(1, { message: "メールアドレスを入力してください" })
  .pipe(RegistrationSchema.shape.email);

const nameSchema = z
  .string({ required_error: "表示名を入力してください" })
  .trim()
  .min(1, { message: "表示名を入力してください" })
  .pipe(RegistrationSchema.shape.name);

// パスワードの決まりは lib passwordHash の 1 か所(登録・再設定・管理者の設定と同じ、値は削らない)
const passwordSchema = passwordRuleSchema;

const agreeToTermsSchema = z.boolean().refine((val) => val === true, {
  message: "利用規約への同意が必要です",
});

/** 共通フィールド */
const baseFields = {
  email: emailSchema,
  name: nameSchema,
  password: passwordSchema,
  role: z.string(),
  profileData: z.record(z.unknown()).optional(),
  inviteCode: z.string().trim().optional(),
  agreeToTerms: agreeToTermsSchema,
  /** 宣伝の同意（上流の画面に項目は無く既定の値も無い = 送らない。チェックを足す fork の値を zod が落とさないための口、D88） */
  marketingConsent: z.boolean().optional(),
};

/** パスワード確認ありスキーマ（double mode） */
const FormSchemaDouble = z
  .object({
    ...baseFields,
    passwordConfirmation: z
      .string({ required_error: "確認用のパスワードを入力してください" })
      .min(1, { message: "確認用のパスワードを入力してください" }),
  })
  .superRefine((value, ctx) => {
    // パスワード確認
    if (value.password !== value.passwordConfirmation) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "パスワードが一致しません",
        path: ["passwordConfirmation"],
      });
    }
    // profileData バリデーション
    validateProfileData(value, ctx);
  });

/** パスワード確認なしスキーマ（single mode） */
const FormSchemaSingle = z
  .object({
    ...baseFields,
  })
  .superRefine((value, ctx) => {
    // profileData バリデーション
    validateProfileData(value, ctx);
  });

export const isDoubleMode = authConfig.signup.passwordInputMode === "double";

export const FormSchema = isDoubleMode ? FormSchemaDouble : FormSchemaSingle;

export type FormValues = {
  email: string;
  name: string;
  password: string;
  passwordConfirmation?: string;
  role: string;
  profileData?: Record<string, unknown>;
  inviteCode?: string;
  agreeToTerms: boolean;
  marketingConsent?: boolean;
};

export const DefaultValues: FormValues = {
  email: "",
  name: "",
  password: "",
  role: REGISTRATION_DEFAULT_ROLE,
  profileData: {},
  inviteCode: "",
  agreeToTerms: false,
  ...(isDoubleMode ? { passwordConfirmation: "" } : {}),
};
