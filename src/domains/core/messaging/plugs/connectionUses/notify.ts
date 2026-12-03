// src/domains/core/messaging/plugs/connectionUses/notify.ts
// 用途 notify(messaging): 提供元(LINE)の公式アカウントから知らせを送る宛先としてつなぐ。鍵は持たない(送るのは公式アカウントの鍵)。
// 1 人 1 つ(同じ提供元の宛先は 1 つ)。宛先 = この許可が生きている身元の subject(auth の listNotifyRecipients、送る口は messagingChannels/line)。
// - granted: 許可の提供元の状態 provider_state に友だちの状態の種 { friend, changedAt } を書く(つなぐ認証で LINE の項目が届けた
//   received "line:friend"。届かなければ書かない = 分からない)。後の変化は auth の connectionEvents の項目 lineFriendStatus が webhook で書く
// - removed: 何もしない(許可の行と provider_state は外す道が先に消す)

import type { ConnectionUseItem } from "@/domains/core/auth/types";
import { LINE_FRIEND_RECEIVED_KEY } from "@/lib/line";

export const use: ConnectionUseItem = {
  name: "notify",
  label: "通知",
  infoAsked: ["name"],
  keyStorage: "none",
  perPersonLimit: 1,
  async granted(ctx) {
    const friend = ctx.received[LINE_FRIEND_RECEIVED_KEY];
    if (typeof friend !== "boolean") return;
    await ctx.setProviderState({ friend, changedAt: new Date().toISOString() });
  },
  async removed() {},
};
