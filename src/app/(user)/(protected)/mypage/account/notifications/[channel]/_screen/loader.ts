// src/app/(user)/(protected)/mypage/account/notifications/[channel]/_screen/loader.ts
// /mypage/account/notifications/[channel](通知の設定の 2 段目 = 1 つの送信チャンネル)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 (user)/(protected) の createLoader(access authenticated。未ログインは /login)。
// 住所は門の機能 messagingPreferences(1 段目と同じ機能、pathPatterns "/mypage/account/notifications/*")が proxy で閉じる。ここでも閉なら notFound。
// 送信チャンネルの鍵は本人の好み(messaging の公開のサービス getMessagePreferences)で確かめ、無い・中身(種別)の無い鍵は notFound。
// 返すのは鍵と表示名だけ(題に使う)。表の中身はセクションコンテナ MessagePreferenceChannel が hook で取る

import "server-only";

import { notFound } from "next/navigation";

import type { ScreenProps } from "@/lib/screens";
import { gate } from "@/featureGate";
import { getMessagePreferences } from "@/domains/core/messaging/services/server";
import { createLoader } from "@/app/(user)/(protected)/guard";

export type MyPageAccountNotificationChannelScreenParams = { channel: string };

/** 確かめた送信チャンネルの鍵と表示名 */
export type MyPageAccountNotificationChannelScreenData = { channelKey: string; channelLabel: string };

export const loadMyPageAccountNotificationChannelScreen = createLoader({
  access: "authenticated",
  key: async (props: ScreenProps<MyPageAccountNotificationChannelScreenParams>): Promise<[string]> => [
    decodeURIComponent((await props.params).channel),
  ],
  load: async ({ getUser }, channelKey): Promise<MyPageAccountNotificationChannelScreenData> => {
    if (!gate.enabled("messagingPreferences")) {
      notFound();
    }
    const user = await getUser();
    if (!user) {
      notFound();
    }
    const preferences = await getMessagePreferences(user.userId);
    const channel = preferences.channels.find((c) => c.key === channelKey && c.kinds.length > 0);
    if (!channel) {
      notFound();
    }
    return { channelKey: channel.key, channelLabel: channel.label };
  },
});
