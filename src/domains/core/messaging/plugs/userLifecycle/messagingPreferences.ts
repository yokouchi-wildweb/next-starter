// src/domains/core/messaging/plugs/userLifecycle/messagingPreferences.ts
// 利用者の節目 cleanup(退会・ソフトデリート)で本人の連絡の好み(カテゴリー × 送信チャンネルの配信停止の行)を消す。
// 個人の設定なので失敗したら退会ごと戻す(required、D38)

import { deletePreferencesOfUser } from "@/domains/core/messaging/services/server";

import type { UserLifecycleItem } from "@/domains/core/user/types";

export const item: UserLifecycleItem = {
  required: true,
  cleanup: {
    tx: (event, tx) => deletePreferencesOfUser(event.userId, tx),
  },
};
