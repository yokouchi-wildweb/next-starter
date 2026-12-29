// src/app/(user)/(protected)/mypage/account/notifications/[channel]/_screen/MyPageAccountNotificationChannelScreen.tsx
// /mypage/account/notifications/[channel] の既定画面(通知の設定の 2 段目 = 1 つの送信チャンネル)。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す
// 見出しと戻る(user の AccountPageHeader、1 段目へ)はほかのマイページの画面と同じ形。題 = 送信チャンネルの表示名。ページの見出しは読み上げだけ

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Stack } from "@/components/Layout/Stack";
import { MessagePreferenceChannel } from "@/domains/core/messaging/components/MessagePreferenceChannel";
import { MESSAGE_PREFERENCES_PAGE_PATH } from "@/domains/core/messaging/constants/preferences";
import { AccountPageHeader } from "@/domains/core/user/components/common/AccountPageHeader";
import { createScreen } from "@/wiring/screen";

import { loadMyPageAccountNotificationChannelScreen } from "./loader";

export const { Screen: MyPageAccountNotificationChannelScreen, generateMetadata } = createScreen({
  load: loadMyPageAccountNotificationChannelScreen,
  render: (data) => (
    <>
      <UserPageTitle srOnly>{`${data.channelLabel}の通知設定`}</UserPageTitle>
      <Stack gap="md">
        <AccountPageHeader title={data.channelLabel} backHref={MESSAGE_PREFERENCES_PAGE_PATH} />
        <MessagePreferenceChannel channelKey={data.channelKey} />
      </Stack>
    </>
  ),
});
