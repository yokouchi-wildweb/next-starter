// src/app/(user)/(protected)/mypage/account/password/_screen/MyPageAccountPasswordScreen.tsx
// /mypage/account/password の既定画面。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す
// 見出しと戻る(user の AccountPageHeader)はこの画面が置き、設定・変更の本体は auth の部品 EditPassword

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Stack } from "@/components/Layout/Stack";
import { EditPassword } from "@/domains/core/auth/components/EditPassword";
import { authConfig } from "@/domains/core/auth/config";
import { AccountPageHeader } from "@/domains/core/user/components/common/AccountPageHeader";
import { createScreen } from "@/wiring/screen";

import { loadMyPageAccountPasswordScreen } from "./loader";

export const { Screen: MyPageAccountPasswordScreen, generateMetadata } = createScreen({
  load: loadMyPageAccountPasswordScreen,
  render: (data) => {
    const { texts } = authConfig.account;
    const title = data.mode === "set" ? texts.passwordSetTitle : texts.passwordChangeTitle;
    return (
      <>
        <UserPageTitle srOnly>{title}</UserPageTitle>
        <Stack gap="md">
          <AccountPageHeader title={title} backHref="/mypage/account" />
          <EditPassword {...data} />
        </Stack>
      </>
    );
  },
});
