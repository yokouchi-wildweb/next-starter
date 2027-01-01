// src/domains/core/auth/services/server/identity/isAppAccount.ts
//
// 提供元のアカウントの id がアプリの利用者の物か。提供元のアカウントを消してよいかの判断に使う(消さない側に倒す):
// 電話番号の確認で出来た一時のアカウント、物理削除した人の以前の Firebase のアカウント(送り箱の auth.deleteFormerAccount)。
// - users.id と同じ(カスタムトークンのアカウントは uid = users.id。論理削除の行も利用者の物)
// - どれかの身元の行の subject と同じ(発行元は問わない)
// 引けない時(DB の障害)は投げる: 呼び手は「利用者の物ではない」と取り違えない

import { userService } from "@/domains/core/user/services/server/userService";

import { hasIdentityWithSubject } from "../connections/store";

/** users.id の形(uuid)。提供元の id の多くはこの形でなく、そのまま uuid の列と比べると DB の誤りになる */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function isAppAccount(accountId: string): Promise<boolean> {
  if (UUID.test(accountId) && (await userService.findIdentityUser(accountId)) !== null) return true;
  return hasIdentityWithSubject(accountId);
}
