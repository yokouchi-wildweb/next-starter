// src/domains/core/userProfile/types/index.ts
// プロフィール関連の型定義

import type { extensionPoints } from "../extensionPoints";
import type { EntityOverride } from "@/lib/domain";
import type { ProfileConfig } from "./profileConfig";

export type { ProfileBase } from "./profileBase";
export type { ProfileConfig, ProfileRelationConfig } from "./profileConfig";
export type { ProfileFieldConfig } from "./field";
export type {
  CoreProfileFieldTag,
  ExtraProfileFieldTag,
  ProfileFieldTag,
} from "./fieldTag";

/**
 * fork の上書き（プロフィールの登録 entities/<ロール ID>Profile/ の隣の entity.override.ts の export const entityOverride）。
 * pnpm generate domain(サービスの土台の searchFields・audit)・pnpm generate role(プロフィールの一覧の tags・searchFields・audit)・pnpm generate cache(cache)が字面で読む。
 * 書ける鍵は宣言（../extensionPoints.ts の profileRegistrations の overrideOf）から引く（表の形を変える fields・汎用の口の apiAccess は無い）
 */
export type ProfileOverride = Partial<Pick<ProfileOverrideValues, (typeof extensionPoints.profileRegistrations.overrideOf)[number]>>;

/** 上書きできる鍵の値の型(宣言の鍵がここに無ければ ProfileOverride が型エラー: 検査されない鍵を開けない) */
type ProfileOverrideValues = Pick<ProfileConfig, "tags" | "searchFields" | "audit"> & { cache: NonNullable<EntityOverride["cache"]> };

/**
 * プロフィールデータの基本型
 * 各プロフィールテーブルで共通のフィールド
 */
export type BaseProfileData = {
  userId: string;
  createdAt?: Date;
  updatedAt?: Date;
};
