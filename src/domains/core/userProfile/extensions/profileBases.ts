// 生成物・編集不可: pnpm generate role が src/domains/core/userProfile/extensionPoints.ts から生成する
// src/domains/core/userProfile/extensions/profileBases.ts

import type { ProfileBase } from "@/domains/core/userProfile/types";
import { contributorProfileBase } from "@/domains/core/userProfile/services/server/contributorProfileBase";

export const profileBases: Record<string, ProfileBase> = {
  contributor: contributorProfileBase,
};
