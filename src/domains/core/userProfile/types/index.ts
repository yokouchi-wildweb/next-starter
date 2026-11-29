// src/domains/core/userProfile/types/index.ts
// プロフィール関連の型定義

import type { extensionPoints } from "../extensionPoints";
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
 * fork の上書き（profiles/<JSON の名前>.override.ts の export const override）。pnpm generate role が読む。
 * 書ける鍵は宣言（../extensionPoints.ts の profileDefinitions の overrideOf）から引く（表の形を変える fields は無い）
 */
export type ProfileOverride = Partial<Pick<ProfileConfig, (typeof extensionPoints.profileDefinitions.overrideOf)[number]>>;

/**
 * プロフィールデータの基本型
 * 各プロフィールテーブルで共通のフィールド
 */
export type BaseProfileData = {
  userId: string;
  createdAt?: Date;
  updatedAt?: Date;
};
