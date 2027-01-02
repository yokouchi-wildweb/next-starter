// 生成物・編集不可: pnpm generate extensions が src/domains/core/user/extensionPoints.ts から生成する
// userLifecycle: 差す側の <ドメイン>/plugs/userLifecycle/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const item(並びは<差す側>/<名前> の順、常に読む: gate.plugs を掛けず項目の enabled で閉じる)

import type { UserLifecycleItem } from "@/domains/core/user/types";

import { item as userLifecycle_analytics_dailyActivities } from "@/domains/core/analytics/plugs/userLifecycle/dailyActivities";
import { item as userLifecycle_auth_connections } from "@/domains/core/auth/plugs/userLifecycle/connections";
import { item as userLifecycle_auth_firebaseAccounts } from "@/domains/core/auth/plugs/userLifecycle/firebaseAccounts";
import { item as userLifecycle_auth_sessionInvalidation } from "@/domains/core/auth/plugs/userLifecycle/sessionInvalidation";
import { item as userLifecycle_messaging_messagingEndpoints } from "@/domains/core/messaging/plugs/userLifecycle/messagingEndpoints";
import { item as userLifecycle_messaging_messagingPreferences } from "@/domains/core/messaging/plugs/userLifecycle/messagingPreferences";
import { item as userLifecycle_messaging_messagingPromotionConsent } from "@/domains/core/messaging/plugs/userLifecycle/messagingPromotionConsent";
import { item as userLifecycle_milestone_milestones } from "@/domains/core/milestone/plugs/userLifecycle/milestones";
import { item as userLifecycle_purchaseRequest_purchaseRequest } from "@/domains/core/purchaseRequest/plugs/userLifecycle/purchaseRequest";
import { item as userLifecycle_userCounter_counters } from "@/domains/core/userCounter/plugs/userLifecycle/counters";
import { item as userLifecycle_wallet_wallet } from "@/domains/core/wallet/plugs/userLifecycle/wallet";

export const userLifecycle: { domain: string | null; name: string; requires: readonly string[]; plug: UserLifecycleItem }[] = [
  { domain: "analytics", name: "dailyActivities", requires: [], plug: userLifecycle_analytics_dailyActivities },
  { domain: "auth", name: "connections", requires: [], plug: userLifecycle_auth_connections },
  { domain: "auth", name: "firebaseAccounts", requires: [], plug: userLifecycle_auth_firebaseAccounts },
  { domain: "auth", name: "sessionInvalidation", requires: [], plug: userLifecycle_auth_sessionInvalidation },
  { domain: "messaging", name: "messagingEndpoints", requires: [], plug: userLifecycle_messaging_messagingEndpoints },
  { domain: "messaging", name: "messagingPreferences", requires: [], plug: userLifecycle_messaging_messagingPreferences },
  { domain: "messaging", name: "messagingPromotionConsent", requires: [], plug: userLifecycle_messaging_messagingPromotionConsent },
  { domain: "milestone", name: "milestones", requires: [], plug: userLifecycle_milestone_milestones },
  { domain: "purchaseRequest", name: "purchaseRequest", requires: ["wallet", "walletHistory"], plug: userLifecycle_purchaseRequest_purchaseRequest },
  { domain: "userCounter", name: "counters", requires: [], plug: userLifecycle_userCounter_counters },
  { domain: "wallet", name: "wallet", requires: [], plug: userLifecycle_wallet_wallet },
];
