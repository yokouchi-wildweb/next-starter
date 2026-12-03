// src/domains/auth/entities/schema.ts

import { USER_PROVIDER_TYPES } from "@/domains/core/user/constants";
import { UserNameSchema } from "@/domains/core/user/entities/userName";
import { z } from "zod";

const IdTokenSchema = z
  .string({ required_error: "認証トークンが不足しています" })
  .trim()
  .min(1, { message: "認証トークンが不足しています" });

const PasswordSchema = z
  .string()
  .min(8, { message: "パスワードは8文字以上で入力してください" })
  .max(128, { message: "パスワードは128文字以内で入力してください" });

const ProviderUidSchema = z
  .string({ required_error: "プロバイダー UID が不足しています" })
  .trim()
  .min(1, { message: "プロバイダー UID が不足しています" });

const EmailSchema = z
  .string()
  .trim()
  .email({ message: "メールアドレスの形式が不正です" });

const OptionalEmailSchema = EmailSchema.optional();

// 古い仮登録・本登録の形(サーバーの道は 02-6 で退役。画面の hooks・client の services が退く指令 30 まで型として残す。
// firebaseSession は PreRegistrationSchema の一部の欄を使う)
// 仮登録用のスキーマ
export const PreRegistrationSchema = z.object({
  providerType: z.enum(USER_PROVIDER_TYPES),
  providerUid: ProviderUidSchema,
  email: OptionalEmailSchema,
  idToken: IdTokenSchema,
});

// 本登録用のスキーマ
export const RegistrationSchema = z.object({
  providerType: z.enum(USER_PROVIDER_TYPES),
  providerUid: ProviderUidSchema,
  email: EmailSchema,
  name: UserNameSchema,
  idToken: IdTokenSchema,
  password: PasswordSchema.optional(),
  /** ロール（指定がない場合は authConfig の defaultRole を使用） */
  role: z.string().optional(),
  /** ロール別プロフィールデータ（hasProfile: true のロールの場合） */
  profileData: z.record(z.unknown()).optional(),
  /** 招待コード（任意） */
  inviteCode: z.string().trim().optional(),
  /** 宣伝の同意（任意。false = 宣伝の種別まるごとの停止を書く、省略 = 何もしない。上流の画面は送らない、D88） */
  marketingConsent: z.boolean().optional(),
});


/**
 * 本登録フォームの送信(POST /api/auth/signup/submit、auth.signupFlow)。誰かとメールは登録の券(httpOnly の Cookie)が持ち、フォームは送らない(D76)
 * - password: メールで登録する時(券に外部の身元が無い時)だけ必須。外部ログインで登録する人は持たない(D89)
 * - agreeToTerms: 規約(利用規約・プライバシーポリシー)への同意。true だけ通す(同意の記録は legal、D109)
 * - consents: 増設点 signupConsents の項目への値(鍵 = 項目の name。上流のフォームに欄は無く形は項目が確かめる、D110)
 * - inviteCode: 省略 = 券の招待の印、"" = 招待を使わない
 */
export const SignupSubmitSchema = z.object({
  name: UserNameSchema,
  password: PasswordSchema.optional(),
  agreeToTerms: z.literal(true, { errorMap: () => ({ message: "利用規約とプライバシーポリシーへの同意が必要です" }) }),
  consents: z.record(z.unknown()).optional(),
  /** ロール(指定がない場合は authConfig の defaultRole を使用) */
  role: z.string().optional(),
  /** ロール別プロフィールデータ(hasProfile: true のロールの場合) */
  profileData: z.record(z.unknown()).optional(),
  inviteCode: z.string().trim().optional(),
});

export type SignupSubmitInput = z.infer<typeof SignupSubmitSchema>;

/**
 * パスワードの再設定(POST /api/auth/password/reset、auth.reset)。token = 再設定のリンクの値(『続ける』の後の画面が送る)、
 * password = 新しいパスワード(本登録と同じ決まり)
 */
export const PasswordResetSchema = z.object({
  token: z.string().min(1, { message: "リンクが不正です" }).max(512, { message: "リンクが不正です" }),
  password: PasswordSchema,
});
