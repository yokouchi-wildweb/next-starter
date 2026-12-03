// src/domains/core/messaging/plugs/connectionUses/notify.ts
// 用途 notify(messaging): 提供元(LINE)の公式アカウントから知らせを送る宛先としてつなぐ。鍵は持たない(送るのは公式アカウントの鍵)。
// 1 人 1 つ(同じ提供元の宛先は 1 つ)。宛先の行は今は userLineProfile が持ち、送り先への切り替えは 02-8。
// granted / removed は今は何もしない(つなぐ道は T60、送り先の行への写しは 02-8)

import type { ConnectionUseItem } from "@/domains/core/auth/types";

export const use: ConnectionUseItem = {
  name: "notify",
  label: "通知",
  infoAsked: ["name"],
  keyStorage: "none",
  perPersonLimit: 1,
  async granted() {},
  async removed() {},
};
