// src/domains/core/userXProfile/plugs/connectionUses/api.ts
// 用途 api(userXProfile): 提供元(X)の API を本人の代わりに呼ぶためにつなぐ。鍵は X の項目の枠 oauth2 に入る(暗号にして書くのは auth のつなぐ道)。
// 1 人 1 つ。鍵の提供元の側の取り消しは、指す許可が 0 になった時に送り箱で(T60)。
// granted / removed は今は何もしない(user_x_profiles の行は 02-8 まで今の道が書く)

import type { ConnectionUseItem } from "@/domains/core/auth/types";

export const use: ConnectionUseItem = {
  name: "api",
  label: "連携",
  infoAsked: ["name"],
  keyStorage: ["oauth2"],
  perPersonLimit: 1,
  async granted() {},
  async removed() {},
};
