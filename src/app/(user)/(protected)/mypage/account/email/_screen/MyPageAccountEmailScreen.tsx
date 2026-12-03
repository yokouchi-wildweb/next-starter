// src/app/(user)/(protected)/mypage/account/email/_screen/MyPageAccountEmailScreen.tsx
// /mypage/account/email の既定画面。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す
// 見出しと戻る(user の AccountPageHeader)はこの画面が置き、変更・登録の本体は auth の部品 EditEmail

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Stack } from "@/components/Layout/Stack";
import { EditEmail } from "@/domains/core/auth/components/EditEmail";
import { authConfig } from "@/domains/core/auth/config";
import { AccountPageHeader } from "@/domains/core/user/components/common/AccountPageHeader";
import { createScreen } from "@/wiring/screen";

import { loadMyPageAccountEmailScreen } from "./loader";

export const { Screen: MyPageAccountEmailScreen, generateMetadata } = createScreen({
  load: loadMyPageAccountEmailScreen,
  render: ({ email }) => {
    const { texts } = authConfig.account;
    const title = email ? texts.emailChangeTitle : texts.emailRegisterTitle;
    return (
      <>
        <UserPageTitle srOnly>{title}</UserPageTitle>
        <Stack gap="md">
          <AccountPageHeader title={title} backHref="/mypage/account" />
          <EditEmail currentEmail={email} />
        </Stack>
      </>
    );
  },
});
