import { z } from "zod";

import { passwordRuleSchema } from "@/lib/passwordHash/rule";

import { UserNameFormSchema } from "@/domains/core/user/entities/userName";
import {
  createProfileDataValidator,
  getProfilesByCategory,
} from "@/domains/core/userProfile/utils";

const nameSchema = UserNameFormSchema;

const emailSchema = z
  .string({ required_error: "メールアドレスを入力してください" })
  .trim()
  .min(1, { message: "メールアドレスを入力してください" })
  .email({ message: "メールアドレスの形式が不正です" });

// パスワードの決まりは lib passwordHash の 1 か所(登録・再設定・管理者の設定と同じ、値は削らない)
const localPasswordSchema = passwordRuleSchema;

// profileData バリデーション関数（adminEdit タグでフィルタリング）
const validateProfileData = createProfileDataValidator(getProfilesByCategory("user"), "adminEdit");

export const FormSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    localPassword: localPasswordSchema,
    role: z.string(),
    profileData: z.record(z.unknown()).optional(),
    user_tag_ids: z.array(z.string()).optional(),
  })
  .superRefine((value, ctx) => {
    validateProfileData(value, ctx);
  });

export type FormValues = {
  name: string;
  email: string;
  localPassword: string;
  role: string;
  profileData?: Record<string, unknown>;
  user_tag_ids?: string[];
};

export const DefaultValues: FormValues = {
  name: "",
  email: "",
  role: "user",
  localPassword: "",
  profileData: {},
  user_tag_ids: [],
};
