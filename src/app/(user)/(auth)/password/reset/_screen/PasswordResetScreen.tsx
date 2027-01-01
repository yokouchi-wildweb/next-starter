// src/app/(user)/(auth)/password/reset/_screen/PasswordResetScreen.tsx
// /password/reset の既定画面(page 層の本体)。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md
//
// リンクの値(t)の取り出しは loader、新しいパスワードの送信(リンクを使い切る POST)はセクションコンテナ ResetPassword。

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { UserPage } from "@/app/(user)/_layout/UserPage";
import { Flex } from "@/components/Layout/Flex";
import { ResetPassword } from "@/domains/core/auth/components/ResetPassword";
import { authConfig } from "@/domains/core/auth/config";
import { createScreen } from "@/wiring/screen";

import { loadPasswordResetScreen } from "./loader";

export const { Screen: PasswordResetScreen, generateMetadata } = createScreen({
  load: loadPasswordResetScreen,
  render: ({ token }) => (
    <UserPage containerType="narrowStack">
      <Flex direction="column" justify="center" align="center" gap="lg">
        <UserPageTitle>{authConfig.passwordReset.texts.resetTitle}</UserPageTitle>
        <ResetPassword token={token} />
      </Flex>
    </UserPage>
  ),
});
