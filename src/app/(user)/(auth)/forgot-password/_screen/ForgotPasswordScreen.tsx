// src/app/(user)/(auth)/forgot-password/_screen/ForgotPasswordScreen.tsx
// /forgot-password の既定画面(page 層の本体)。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける。手順: src/lib/screens/README.md
//
// loader は access の評価と行き先(returnTo)の検めだけ。送信はセクションコンテナ ForgotPassword が hook で行う。

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { UserPage } from "@/app/(user)/_layout/UserPage";
import { Flex } from "@/components/Layout/Flex";
import { ForgotPassword } from "@/domains/core/auth/components/ForgotPassword";
import { authConfig } from "@/domains/core/auth/config";
import { createScreen } from "@/wiring/screen";

import { loadForgotPasswordScreen } from "./loader";

export const { Screen: ForgotPasswordScreen, generateMetadata } = createScreen({
  load: loadForgotPasswordScreen,
  render: ({ destination }) => (
    <UserPage containerType="narrowStack">
      <Flex direction="column" justify="center" align="center" gap="lg">
        <UserPageTitle>{authConfig.passwordReset.texts.forgotTitle}</UserPageTitle>
        <ForgotPassword destination={destination} />
      </Flex>
    </UserPage>
  ),
});
