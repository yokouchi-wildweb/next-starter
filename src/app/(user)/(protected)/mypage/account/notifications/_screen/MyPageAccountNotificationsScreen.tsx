// src/app/(user)/(protected)/mypage/account/notifications/_screen/MyPageAccountNotificationsScreen.tsx
// /mypage/account/notifications の既定画面(通知の設定)。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す
// 見出しと戻る(user の AccountPageHeader、カードのあるマイページのトップへ)はほかのマイページの画面と同じ形。ページの見出しは読み上げだけ(見える見出しは 1 つ)

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Stack } from "@/components/Layout/Stack";
import { MessagePreferences } from "@/domains/core/messaging/components/MessagePreferences";
import { AccountPageHeader } from "@/domains/core/user/components/common/AccountPageHeader";
import { createScreen } from "@/wiring/screen";

import { loadMyPageAccountNotificationsScreen } from "./loader";

export const { Screen: MyPageAccountNotificationsScreen, generateMetadata } = createScreen({
  load: loadMyPageAccountNotificationsScreen,
  render: () => (
    <>
      <UserPageTitle srOnly>通知設定</UserPageTitle>
      <Stack gap="md">
        <AccountPageHeader title="通知設定" backHref="/mypage" />
        <MessagePreferences />
      </Stack>
    </>
  ),
});
