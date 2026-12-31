// src/domains/core/user/services/server/helpers/selfUpdate.ts
// 本人の更新(updateSelf)の規則。主体は呼び手(route の ctx.user)が渡す。パスワードの持ち方(自前・提供元)では分けない。

import { UserSelfUpdateSchema, UserUpdateByAdminSchema } from "@/domains/core/user/entities";
import { getRoleCategory } from "@/domains/core/user/constants";

type SelfUpdateActor = { userId: string; role: string };

/** 管理者が自分を編集するときは管理者のスキーマ、それ以外は本人のスキーマ */
export function selfUpdateSchema(actor: SelfUpdateActor) {
  return getRoleCategory(actor.role) === "admin" ? UserUpdateByAdminSchema : UserSelfUpdateSchema;
}
