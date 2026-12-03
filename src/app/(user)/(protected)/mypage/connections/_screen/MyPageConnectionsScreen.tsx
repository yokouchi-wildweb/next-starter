// src/app/(user)/(protected)/mypage/connections/_screen/MyPageConnectionsScreen.tsx
// /mypage/connections の既定画面。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Connections } from "@/domains/core/auth/components/Connections";
import { createScreen } from "@/wiring/screen";

import { loadMyPageConnectionsScreen } from "./loader";

export const { Screen: MyPageConnectionsScreen, generateMetadata } = createScreen({
  load: loadMyPageConnectionsScreen,
  render: (data) => (
    <>
      <UserPageTitle srOnly>つないでいるアカウント</UserPageTitle>
      <Connections {...data} />
    </>
  ),
});
