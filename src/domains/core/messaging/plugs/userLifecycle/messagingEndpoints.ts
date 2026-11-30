// src/domains/core/messaging/plugs/userLifecycle/messagingEndpoints.ts
// 利用者の節目 cleanup(退会・ソフトデリート)で本人の端末の帳簿(プッシュのトークン・電話番号など)を消す。
// 個人の情報なので失敗したら退会ごと戻す(required)

import { deleteEndpointsOfUser } from "@/domains/core/messaging/services/server";

import type { UserLifecycleItem } from "@/domains/core/user/types";

export const item: UserLifecycleItem = {
  required: true,
  cleanup: {
    tx: (event, tx) => deleteEndpointsOfUser(event.userId, tx),
  },
};
