// src/domains/core/demo/plugs/expiryRules/guestDemoUsers.ts
// 増設点 expiryRules の項目: ゲストのデモ利用者(users の匿名のデモの行)を最後の利用から guestExpiry.days 日で消す(設定 guestExpiry.enabled、既定 切)。
// - 条件: ゲスト(../../utils/guestDemoUser.ts)かつ COALESCE(last_authenticated_at, created_at) が days 日より前。
//   期限の規則は 1 つの列しか取れないので、created_at(索引あり)で先に絞り、最後の利用の COALESCE は where に書く
// - 消し方: remove = user の公開の手順 userService.hardDelete を 1 人ずつ(users は user の表。直の DELETE はしない、札 expiry_rules)
// - 個人情報の削除ではない(pii false: fork の上書きで止められる)

import { sql } from "drizzle-orm";

import { demoConfig } from "@/domains/core/demo/config";
import { removeExpiredGuestDemoUsers } from "@/domains/core/demo/services/server/guestExpiry";
import { GUEST_DEMO_USER_WHERE } from "@/domains/core/demo/utils/guestDemoUser";
import type { ExpiryRule } from "@/lib/cron/points";

const days = () => Math.floor(demoConfig.guestExpiry.days);

export const rule: ExpiryRule = {
  table: "users",
  key: "id",
  rule: { kind: "age", column: "created_at", days },
  where: sql`${GUEST_DEMO_USER_WHERE} AND COALESCE(last_authenticated_at, created_at) < now() - make_interval(days => ${days()})`,
  remove: removeExpiredGuestDemoUsers,
  enabled: demoConfig.guestExpiry.enabled,
  pii: false,
};
