// src/domains/core/auth/components/Connections/rowView.ts
// 連携サービスの 1 行に何を出すか(D145 D147 D151 (1))。行 = hook useMyConnections の 1 件(開いた提供元ごと)。
// - connect: 開いているのに付いていない用途がある → ［連携する］(足りない分だけ足す、同じ身元)
// - remove: 付いている用途がある → ［解除］(確認の窓に止まる物を 1 用途 1 行)/ 単独のログイン方法なら "soleLogin"(解除の代わりの案内)/ 無ければ null
// - displayName: 提供元での名前(設定 showNames が false ならサーバーが送らない)

import type { AccountConnection } from "@/domains/core/auth/services/client/connections";

export type ConnectionRowView = {
  connect: boolean;
  remove: "button" | "soleLogin" | null;
  displayName: string | null;
};

export function connectionRowView(row: AccountConnection): ConnectionRowView {
  const attached = row.stops.length > 0;
  return {
    connect: row.missing.length > 0,
    remove: !attached ? null : row.soleLogin ? "soleLogin" : "button",
    displayName: attached && row.displayName ? row.displayName : null,
  };
}
