// src/domains/core/auth/hooks/registration/signupFormEntities.ts
// 本登録フォーム(/signup/register、登録の券の値)の入力。パスワードの欄はメールで登録する時だけ(券の needsPassword、D89)。
// 内部ファイル: 公開の入口は hooks/useSignupRegistrationForm

import { z } from "zod";

import { authConfig } from "@/domains/auth/config";
import { REGISTRATION_DEFAULT_ROLE } from "@/domains/core/auth/constants/registration";
import { RegistrationSchema } from "@/domains/core/auth/entities";
import { createProfileDataValidator } from "@/domains/core/userProfile/utils";
import { passwordRuleSchema } from "@/lib/passwordHash/rule";

import { REGISTRATION_PROFILES } from "./registrationProfiles";

const validateProfileData = createProfileDataValidator(REGISTRATION_PROFILES, "registration");

/** パスワード(確認)の欄を出すか(authConfig.signup.passwordInputMode === "double") */
export const isDoubleMode = authConfig.signup.passwordInputMode === "double";

export type SignupFormValues = {
  name: string;
  password?: string;
  passwordConfirmation?: string;
  role: string;
  profileData?: Record<string, unknown>;
  inviteCode?: string;
  agreeToTerms: boolean;
  /** 同意の差し込み(増設点 signupConsents の項目の名前 → チェック、既定 false) */
  consents: Record<string, boolean>;
};

const nameSchema = z
  .string({ required_error: "表示名を入力してください" })
  .trim()
  .min(1, { message: "表示名を入力してください" })
  .pipe(RegistrationSchema.shape.name);

/** 券の値で形が決まる(パスワードの要否) */
export function buildSignupFormSchema({ needsPassword }: { needsPassword: boolean }) {
  return z
    .object({
      name: nameSchema,
      password: needsPassword ? passwordRuleSchema : z.string().optional(),
      passwordConfirmation: z.string().optional(),
      role: z.string(),
      profileData: z.record(z.unknown()).optional(),
      inviteCode: z.string().trim().optional(),
      agreeToTerms: z.boolean().refine((value) => value === true, { message: "利用規約とプライバシーポリシーへの同意が必要です" }),
      consents: z.record(z.boolean()),
    })
    .superRefine((value, ctx) => {
      if (needsPassword && isDoubleMode) {
        if (!value.passwordConfirmation) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "確認用のパスワードを入力してください", path: ["passwordConfirmation"] });
        } else if (value.password !== value.passwordConfirmation) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "パスワードが一致しません", path: ["passwordConfirmation"] });
        }
      }
      validateProfileData(value, ctx);
    });
}

export function signupFormDefaults(initialName: string, slotNames: readonly string[]): SignupFormValues {
  return {
    name: initialName,
    password: "",
    passwordConfirmation: "",
    role: REGISTRATION_DEFAULT_ROLE,
    profileData: {},
    inviteCode: "",
    agreeToTerms: false,
    consents: Object.fromEntries(slotNames.map((name) => [name, false])),
  };
}
