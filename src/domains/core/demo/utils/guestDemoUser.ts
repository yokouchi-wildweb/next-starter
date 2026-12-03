// src/domains/core/demo/utils/guestDemoUser.ts
//
// ゲストのデモ利用者の条件(1 か所、D52): ゲスト = is_demo かつメールが無い かつ身元(auth_identities の行)を 1 つも持たない。
// デモのログイン(demoLogin → userService.createGuestDemoUser)が作る匿名の行が当たる。
// シードのデモの行(メールあり)と管理画面で作るデモの行(メール・自前の身元あり)は当たらない。
// - SQL(期限の削除の項目の where)と TS(消す直前の確かめ直し)を同じ意味で持つ。片方を変えたらもう片方も
// - 身元の有無は auth の公開の読み口(withoutIdentitySql・identitiesOf)で見る(身元の表は auth の物)。サーバーでだけ読む

import { sql, type SQL } from "drizzle-orm";

import { withoutIdentitySql } from "@/domains/core/auth/services/server/identity";

/** users の行のうちゲストのデモ利用者(SQL、users の列の字面) */
export const GUEST_DEMO_USER_WHERE: SQL = sql`is_demo = true AND email IS NULL AND ${withoutIdentitySql(sql`users.id`)}`;

/** 条件が読む行の欄 */
export type GuestDemoUserFields = {
  isDemo: boolean | null;
  email: string | null;
  lastAuthenticatedAt: Date | null;
  createdAt: Date | null;
};

/** ゲストのデモ利用者か(GUEST_DEMO_USER_WHERE と同じ意味。identityCount = その利用者の身元の数) */
export function isGuestDemoUser(user: GuestDemoUserFields, identityCount: number): boolean {
  return user.isDemo === true && user.email === null && identityCount === 0;
}

/** 最後の利用の時刻(最終ログイン、無ければ作成)。SQL の COALESCE(last_authenticated_at, created_at) と同じ */
export function guestLastActiveAt(user: GuestDemoUserFields): Date | null {
  return user.lastAuthenticatedAt ?? user.createdAt;
}
