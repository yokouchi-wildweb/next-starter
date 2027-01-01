// 生成物・編集不可: pnpm generate extensions が src/domains/core/outbox/extensionPoints.ts から生成する
// outboxHandlers: 差す側の <ドメイン>/plugs/outboxHandlers/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const handler(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す。隣の <名前>.override.ts の maxAttempts・backoff を重ねる)

import type { OutboxHandler } from "@/domains/core/outbox/points";

import { handler as outboxHandlers_auth_deleteAccount } from "@/domains/core/auth/plugs/outboxHandlers/deleteAccount";
import { handler as outboxHandlers_auth_deleteCustomTokenAccount } from "@/domains/core/auth/plugs/outboxHandlers/deleteCustomTokenAccount";
import { handler as outboxHandlers_auth_deleteFormerAccount } from "@/domains/core/auth/plugs/outboxHandlers/deleteFormerAccount";
import { handler as outboxHandlers_auth_disableAccount } from "@/domains/core/auth/plugs/outboxHandlers/disableAccount";
import { handler as outboxHandlers_auth_notifyLoginLocked } from "@/domains/core/auth/plugs/outboxHandlers/notifyLoginLocked";
import { handler as outboxHandlers_auth_revokeProviderKey } from "@/domains/core/auth/plugs/outboxHandlers/revokeProviderKey";
import { handler as outboxHandlers_auth_revokeSessions } from "@/domains/core/auth/plugs/outboxHandlers/revokeSessions";

export const outboxHandlers: { domain: string | null; name: string; requires: readonly string[]; plug: OutboxHandler }[] = [
  { domain: "auth", name: "deleteAccount", requires: [], plug: outboxHandlers_auth_deleteAccount },
  { domain: "auth", name: "deleteCustomTokenAccount", requires: [], plug: outboxHandlers_auth_deleteCustomTokenAccount },
  { domain: "auth", name: "deleteFormerAccount", requires: [], plug: outboxHandlers_auth_deleteFormerAccount },
  { domain: "auth", name: "disableAccount", requires: [], plug: outboxHandlers_auth_disableAccount },
  { domain: "auth", name: "notifyLoginLocked", requires: [], plug: outboxHandlers_auth_notifyLoginLocked },
  { domain: "auth", name: "revokeProviderKey", requires: [], plug: outboxHandlers_auth_revokeProviderKey },
  { domain: "auth", name: "revokeSessions", requires: [], plug: outboxHandlers_auth_revokeSessions },
];
