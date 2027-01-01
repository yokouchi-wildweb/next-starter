// src/domains/core/user/entities/user/schema.ts

import { USER_ROLES, USER_STATUSES } from "@/domains/core/user/constants";
import { PhoneNumberSchema } from "@/domains/core/user/entities/phoneNumber";
import { UserNameNullishSchema, UserNameSchema } from "@/domains/core/user/entities/userName";
import { storageMediaValueSchema } from "@/lib/storage";
import { normalizeEmail } from "@/utils/normalizeEmail";
import { emptyToNull } from "@/utils/string";
import { z } from "zod";

export const UserCoreSchema = z.object({
  role: z.enum(USER_ROLES),
  status: z.enum(USER_STATUSES),
  isDemo: z.boolean().default(false),
  // 保存する形は normalizeEmail(前後の空白・NFC・小文字、D91 (a))。1 メール 1 アカウントの一意(D73)はこの形で比べる
  email: z
    .string()
    .trim()
    .email()
    .nullish()
    .transform((value) => emptyToNull(value))
    .transform((value) => (value == null ? value : normalizeEmail(value))),
  lastAuthenticatedAt: z.coerce.date().nullish(),
  phoneNumber: PhoneNumberSchema.nullish(),
  phoneVerifiedAt: z.coerce.date().nullish(),
  avatarUrl: storageMediaValueSchema.nullish(),
  signupIp: z.string().nullish(),
  metadata: z.record(z.unknown()).default({}),
  deletedAt: z.coerce.date().nullish(),
  name: UserNameNullishSchema,
  /** 管理者メモ (機能フラグ enableUserMemo で UI 切り替え。空文字は null に正規化) */
  adminMemo: z
    .string()
    .nullish()
    .transform((value) => emptyToNull(value)),
  // セッション失効境界時刻。user の invalidateSessionBoundary(auth の invalidateSessionsForUser と userLifecycle の項目が呼ぶ)だけが書く。
  sessionsInvalidatedAt: z.coerce.date().nullish(),
  user_tag_ids: z.array(z.string()).optional(),
});
/** ユーザー更新用に項目をオプショナルにしたスキーマ */
export const UserOptionalSchema = UserCoreSchema.partial();
/**
 * 管理者がユーザー情報を更新する際のスキーマ。
 * 許可するフィールドをホワイトリストで明示的に指定。
 * avatarUrl: 管理者が自分のアバターを /api/me/profile で変える経路にも使われるため含める
 * （update ラッパーは操作者が admin ならこのスキーマを使う）。書けるのは storage binding が通す
 * 「操作者本人が上げた未紐付けの ref」か同じ値・null だけで、他人の画像は 400 になる。
 * パスワードは users に無い: auth の setAccountPassword だけが資格の表に書く。
 * role は含めない: ロールは changeRole(監査つき)だけが書く(update は今と違う role を 400 で拒む)。
 * status は含めない: 状態は changeStatus など状態の履歴(節目 statusChanged)を書くサービスだけが書く(update は status を 400 で拒む)。
 */
export const UserUpdateByAdminSchema = UserOptionalSchema.pick({
  name: true,
  email: true,
  isDemo: true,
  phoneNumber: true,
  adminMemo: true,
  avatarUrl: true,
});
/**
 * 一般ユーザーが自身でプロフィール情報を更新する際のスキーマ。
 * 許可するフィールドをホワイトリストで明示的に指定(パスワードは含めない: 本人の変更は auth の流れ)。
 */
export const UserSelfUpdateSchema = UserOptionalSchema.pick({
  name: true,
  email: true,
  avatarUrl: true,
});
// 登録経路（本登録・仮登録）のエラーはそのまま DomainError のメッセージになり、利用者に届く。
// Zod 既定の英語メッセージ（"Invalid email" など）を出さないよう、全項目に日本語のメッセージを持たせる。
// role / status / lastAuthenticatedAt はサーバーが入れる値なので、外れたら内部の不整合として汎用文言にする
const REGISTRATION_INTERNAL_ERROR = { errorMap: () => ({ message: "登録情報が不正です" }) };
const RegistrationEmailSchema = z
  .string({ invalid_type_error: "メールアドレスの形式が正しくありません" })
  .trim()
  .email({ message: "メールアドレスの形式が正しくありません" })
  .nullish()
  .transform((value) => emptyToNull(value))
  .transform((value) => (value == null ? value : normalizeEmail(value)));
/**
 * 本登録時のユーザー有効化スキーマ。
 * pending → active への状態遷移で更新可能なフィールドを定義。
 */
export const UserActivationSchema = z.object({
  role: z.enum(USER_ROLES, REGISTRATION_INTERNAL_ERROR),
  status: z.literal("active", REGISTRATION_INTERNAL_ERROR),
  name: UserNameSchema,
  email: RegistrationEmailSchema,
  lastAuthenticatedAt: z.coerce.date(REGISTRATION_INTERNAL_ERROR),
});
