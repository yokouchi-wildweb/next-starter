// src/domains/core/messaging/constants/preferences.ts
//
// 好み(カテゴリー × 送信チャンネルの配信停止)の利用者のページと API の住所。
// 門 messagingPreferences の pathPatterns(src/featureGate/rules/messagingPreferences.ts)と同じ値を持つ(API はテストで照合。ページの住所はページと一緒に規則へ足す)。

/** 好みのページ(マイページのアカウントの設定の並び) */
export const MESSAGE_PREFERENCES_PAGE_PATH = "/mypage/account/notifications";

/** 1 つの送信チャンネルの好みのページ(2 段目、/mypage/account/notifications/<送信チャンネルの鍵>。門の pathPatterns は "<好みのページ>/*") */
export function messagePreferenceChannelPath(channelKey: string): string {
  return `${MESSAGE_PREFERENCES_PAGE_PATH}/${encodeURIComponent(channelKey)}`;
}

/** 好みの読み書きの API(本人の行だけ) */
export const MESSAGE_PREFERENCES_API_PATH = "/api/me/messaging/preferences";
