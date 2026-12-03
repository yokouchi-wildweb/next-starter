// src/app/(user)/(auth)/signup/_screen/SignupScreen.tsx
// /signup(ユーザー登録の入口)の既定画面(page 層の本体)。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける。手順: src/lib/screens/README.md
//
// loader は登録の後の行き先(returnTo)と外部の入口。事前登録モード時の /signup → /entry は Proxy 層(redirectProxy)が担う。
// メールを送った後・登録済みの案内は同じ画面(SignupEmailForm、D86)。

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { UserPage } from "@/app/(user)/_layout/UserPage";
import { Signup } from "@/domains/core/auth/components/Signup";
import { createScreen } from "@/wiring/screen";

import { loadSignupScreen } from "./loader";

export const { Screen: SignupScreen, generateMetadata } = createScreen({
  load: loadSignupScreen,
  render: ({ destination, loginEntries }) => (
    <UserPage containerType="narrowStack">
      <UserPageTitle>ユーザー登録</UserPageTitle>
      <Signup destination={destination ?? undefined} loginEntries={loginEntries} />
    </UserPage>
  ),
});
