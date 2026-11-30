// src/domains/core/wallet/plugs/userLifecycle/wallet.ts
// 利用者の節目 cleanup(退会・ソフトデリート)で全ウォレットの残高(balance / locked_balance)を 0 にクリア + 履歴記録

import { gate } from "@/featureGate";
import { clearBalance } from "@/domains/core/wallet/services/server/clearBalance";

import type { UserLifecycleItem } from "@/domains/core/user/types";

export const item: UserLifecycleItem = {
  required: true,
  enabled: () => gate.enabled("wallet"),
  cleanup: {
    tx: (event, tx) => clearBalance(event.userId, tx),
  },
};
