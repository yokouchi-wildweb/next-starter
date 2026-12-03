// 生成物・編集不可: pnpm generate extensions が src/domains/core/auth/extensionPoints.ts から生成する
// connectionUses: 差す側の <ドメイン>/plugs/connectionUses/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const use(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { ConnectionUseItem } from "@/domains/core/auth/types";

import { use as connectionUses_auth_login } from "@/domains/core/auth/plugs/connectionUses/login";
import { use as connectionUses_messaging_notify } from "@/domains/core/messaging/plugs/connectionUses/notify";
import { use as connectionUses_userXProfile_api } from "@/domains/core/userXProfile/plugs/connectionUses/api";

export const connectionUses: { domain: string | null; name: string; requires: readonly string[]; plug: ConnectionUseItem }[] = [
  { domain: "auth", name: "login", requires: [], plug: connectionUses_auth_login },
  { domain: "messaging", name: "notify", requires: [], plug: connectionUses_messaging_notify },
  { domain: "userXProfile", name: "api", requires: [], plug: connectionUses_userXProfile_api },
];
