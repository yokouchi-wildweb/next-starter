// src/app/(user)/(auth)/auth/continue/_screen/AuthContinueScreen.tsx
// /auth/continue(新規登録のリンクの着地)の既定画面(page 層の本体)。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける。手順: src/lib/screens/README.md
//
// 種類の振り分け(再設定は /password/reset へ)は loader、『続ける』はセクションコンテナ SignupContinue。

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { UserPage } from "@/app/(user)/_layout/UserPage";
import { SignupContinue } from "@/domains/core/auth/components/SignupContinue";
import { createScreen } from "@/wiring/screen";

import { loadAuthContinueScreen } from "./loader";

export const { Screen: AuthContinueScreen, generateMetadata } = createScreen({
  load: loadAuthContinueScreen,
  render: ({ token }) => (
    <UserPage containerType="narrowStack">
      <UserPageTitle srOnly>ユーザー登録</UserPageTitle>
      <SignupContinue token={token} />
    </UserPage>
  ),
});
