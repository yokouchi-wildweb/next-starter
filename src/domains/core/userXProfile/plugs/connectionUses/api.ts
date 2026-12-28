// src/domains/core/userXProfile/plugs/connectionUses/api.ts
// 用途 api(userXProfile): 提供元(X)の API を本人の代わりに呼ぶためにつなぐ。鍵は X の項目の枠 oauth2 に入る。1 人 1 つ。
// 鍵の扱いは auth が全部する: つなぐ道が暗号にして書き、外す道・退会が使えない印をつけて送り箱で提供元の側を取り消す。
// 監査は auth の auth.connection.granted / removed。だから granted / removed はこの項目では何もしない。
// 使う側: services/server(getValidClient = auth の readKey で鍵、期限切れの取り直しと書き戻しも auth)

import type { ConnectionUseItem } from "@/domains/core/auth/types";

export const use: ConnectionUseItem = {
  name: "api",
  label: "X への投稿",
  infoAsked: ["name", "preferred_username"],
  keyStorage: ["oauth2"],
  perPersonLimit: 1,
  async granted() {},
  async removed() {},
};
