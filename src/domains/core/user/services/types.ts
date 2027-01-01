// src/domains/core/user/services/types.ts

import type { UserOptionalFields, User } from "@/domains/core/user/entities";
import type { UserBulkUpdateField } from "@/domains/user/config";

export type CreateUserInput = {
  name: string;
  email: string;
  role: User["role"];
  password: string;
  profileData?: Record<string, unknown>;
  user_tag_ids?: string[];
};

export type CreateDemoUserInput = {
  name: string;
  email: string;
  role: User["role"];
  password: string;
  profileData?: Record<string, unknown>;
};

/** role は無い: ロールを変えるのは changeRole だけ(今と違う role が来ると 400) */
export type UpdateUserInput = Partial<Omit<UserOptionalFields, "role">> & {
  profileData?: Record<string, unknown>;
  user_tag_ids?: string[];
};

/** 一括更新で渡せる列(userConfig.bulkUpdate.fields。許可の無い列はサーバーが 400 で拒否する) */
export type UserBulkUpdateInput = Pick<UpdateUserInput, UserBulkUpdateField>;
