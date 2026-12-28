// src/app/(user)/(protected)/mypage/connections/_screen/MyPageConnectionsScreen.tsx
// /mypage/connections の既定画面。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す
// 見出しと戻る(user の AccountPageHeader、マイページへ)はこの画面が置き、名前は設定 connectionsDisplay.texts.pageTitle(D143)。
// 部品 Connections の h2(連携中のサービス・サービスを連携する)はその下の節の見出し

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Stack } from "@/components/Layout/Stack";
import { Connections } from "@/domains/core/auth/components/Connections";
import { authConfig } from "@/domains/core/auth/config";
import { AccountPageHeader } from "@/domains/core/user/components/common/AccountPageHeader";
import { createScreen } from "@/wiring/screen";

import { loadMyPageConnectionsScreen } from "./loader";

export const { Screen: MyPageConnectionsScreen, generateMetadata } = createScreen({
  load: loadMyPageConnectionsScreen,
  render: (data) => {
    const { pageTitle } = authConfig.connectionsDisplay.texts;
    return (
      <>
        <UserPageTitle srOnly>{pageTitle}</UserPageTitle>
        <Stack gap="lg">
          <AccountPageHeader title={pageTitle} backHref="/mypage" />
          <Connections {...data} />
        </Stack>
      </>
    );
  },
});
