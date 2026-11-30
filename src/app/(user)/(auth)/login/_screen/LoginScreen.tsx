// src/app/(user)/(auth)/login/_screen/LoginScreen.tsx
// /login の既定画面(page 層の本体)。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md
//
// ログイン後の遷移先とログイン済みの redirect は loader が担う。フォームはセクションコンテナ UserLogin。

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { UserPage } from "@/app/(user)/_layout/UserPage";
import { Flex } from "@/components/Layout/Flex";
import { UserLogin } from "@/domains/core/auth/components/UserLogin";
import { createScreen } from "@/wiring/screen";

import { loadLoginScreen } from "./loader";

export const { Screen: LoginScreen, generateMetadata } = createScreen({
  load: loadLoginScreen,
  render: ({ redirectTo, loginEntries, loginError }) => (
    <UserPage containerType="narrowStack">
      <Flex direction="column" justify="center" align="center" gap="lg">
        <UserPageTitle>ログイン</UserPageTitle>
        <UserLogin redirectTo={redirectTo} loginEntries={loginEntries} loginError={loginError} />
      </Flex>
    </UserPage>
  ),
});
