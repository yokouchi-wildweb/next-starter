// src/domains/core/demo/utils/guestDemoUser.ts
//
// ゲストのデモ利用者の条件(1 か所)。ゲスト = デモのログイン(demoLogin → userService.createGuestDemoUser)が作る匿名の行。
// 今の users の列の上の条件(order 17 の AMENDMENT 1): is_demo かつ provider_type custom かつ provider_uid が demo-user- で始まり、email が無い。
// シードのデモの行(demo-user-u001、email あり)と管理画面で作るデモの行(local、email あり)は当たらない。
// シート 02 で身元の表に移った時、D16 の「is_demo かつ身元を持たない」に置き換える
// - SQL(期限の削除の項目の where)と TS(消す直前の確かめ直し)を同じ意味で持つ。片方を変えたらもう片方も

import { sql, type SQL } from "drizzle-orm";

/** ゲストの行の provider_type と provider_uid の頭(createGuestDemoUser の形) */
export const GUEST_DEMO_PROVIDER_TYPE = "custom";
export const GUEST_DEMO_PROVIDER_UID_PREFIX = "demo-user-";

/** users の行のうちゲストのデモ利用者(SQL、users の列の字面) */
export const GUEST_DEMO_USER_WHERE: SQL = sql`is_demo = true AND provider_type = ${GUEST_DEMO_PROVIDER_TYPE} AND provider_uid LIKE ${`${GUEST_DEMO_PROVIDER_UID_PREFIX}%`} AND email IS NULL`;

/** 条件が読む行の欄 */
export type GuestDemoUserFields = {
  isDemo: boolean | null;
  providerType: string | null;
  providerUid: string | null;
  email: string | null;
  lastAuthenticatedAt: Date | null;
  createdAt: Date | null;
};

/** ゲストのデモ利用者か(GUEST_DEMO_USER_WHERE と同じ意味) */
export function isGuestDemoUser(user: GuestDemoUserFields): boolean {
  return (
    user.isDemo === true &&
    user.providerType === GUEST_DEMO_PROVIDER_TYPE &&
    typeof user.providerUid === "string" &&
    user.providerUid.startsWith(GUEST_DEMO_PROVIDER_UID_PREFIX) &&
    user.email === null
  );
}

/** 最後の利用の時刻(最終ログイン、無ければ作成)。SQL の COALESCE(last_authenticated_at, created_at) と同じ */
export function guestLastActiveAt(user: GuestDemoUserFields): Date | null {
  return user.lastAuthenticatedAt ?? user.createdAt;
}
