// src/app/(user)/(protected)/mypage/connections/claim/_screen/MyPageConnectionClaimScreen.tsx
// /mypage/connections/claim の既定画面。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す
// 見出しと戻る(user の AccountPageHeader、連携サービスの画面へ)はこの画面が置き、名前は設定 connectionsDisplay.texts.claimTitle(D143)。
// 部品 ConnectionClaim は showTitle={false} で同じ見出しを重ねない(『連携せずに進む』は行き先 next へ)

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Stack } from "@/components/Layout/Stack";
import { ConnectionClaim } from "@/domains/core/auth/components/ConnectionClaim";
import { authConfig } from "@/domains/core/auth/config";
import { AccountPageHeader } from "@/domains/core/user/components/common/AccountPageHeader";
import { createScreen } from "@/wiring/screen";

import { loadMyPageConnectionClaimScreen } from "./loader";

export const { Screen: MyPageConnectionClaimScreen, generateMetadata } = createScreen({
  load: loadMyPageConnectionClaimScreen,
  render: ({ next }) => {
    const { claimTitle } = authConfig.connectionsDisplay.texts;
    return (
      <>
        <UserPageTitle srOnly>{claimTitle}</UserPageTitle>
        <Stack gap="lg">
          <AccountPageHeader title={claimTitle} backHref="/mypage/connections" />
          <ConnectionClaim next={next} showTitle={false} />
        </Stack>
      </>
    );
  },
});
