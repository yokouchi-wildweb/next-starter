// src/app/(user)/(protected)/mypage/connections/_screen/MyPageConnectionsScreen.tsx
// /mypage/connections の既定画面。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す
// 見出しと戻る(user の AccountPageHeader、マイページへ)と説明はこの画面が置き、文言は設定 connectionsDisplay.texts の pageTitle / pageDescription(D143 D145)。
// その下に部品 Connections(開いた提供元を 1 行ずつ、見出しの段は無い)

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { Connections } from "@/domains/core/auth/components/Connections";
import { authConfig } from "@/domains/core/auth/config";
import { AccountPageHeader } from "@/domains/core/user/components/common/AccountPageHeader";
import { createScreen } from "@/wiring/screen";

import { loadMyPageConnectionsScreen } from "./loader";

export const { Screen: MyPageConnectionsScreen, generateMetadata } = createScreen({
  load: loadMyPageConnectionsScreen,
  render: (data) => {
    const { pageTitle, pageDescription } = authConfig.connectionsDisplay.texts;
    return (
      <>
        <UserPageTitle srOnly>{pageTitle}</UserPageTitle>
        <Stack gap="lg">
          <Stack gap="xs">
            <AccountPageHeader title={pageTitle} backHref="/mypage" />
            <Para size="sm" tone="muted" className="my-0">
              {pageDescription}
            </Para>
          </Stack>
          <Connections {...data} />
        </Stack>
      </>
    );
  },
});
