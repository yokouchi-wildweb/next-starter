// 生成物・編集不可: pnpm generate extensions が src/domains/core/auth/extensionPoints.ts から生成する
// connectionEvents: 差す側の <ドメイン>/plugs/connectionEvents/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const item(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { ConnectionEventHandler } from "@/domains/core/auth/types";

import { item as connectionEvents_auth_lineFriendStatus } from "@/domains/core/auth/plugs/connectionEvents/lineFriendStatus";

export const connectionEvents: { domain: string | null; name: string; requires: readonly string[]; plug: ConnectionEventHandler }[] = [
  { domain: "auth", name: "lineFriendStatus", requires: [], plug: connectionEvents_auth_lineFriendStatus },
];
