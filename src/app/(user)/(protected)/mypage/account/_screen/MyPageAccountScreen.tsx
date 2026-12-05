// src/app/(user)/(protected)/mypage/account/_screen/MyPageAccountScreen.tsx
// /mypage/account の既定画面。上流所有。下流は編集・削除せず、
// 差し替えるときは同じルートの _components/ に自分の Screen を作り page.tsx を向ける(loader の import は ../_screen/loader に直す)。
// 手順: src/lib/screens/README.md。mypage 配下は layout が UserPage を巻くので fragment を返す

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { authConfig } from "@/domains/core/auth/config";
import { AccountDetails } from "@/domains/core/user/components/AccountDetails";
import { userConfig } from "@/domains/core/user/config";
import { createScreen } from "@/wiring/screen";

import { loadMyPageAccountScreen } from "./loader";

/** メールとパスワードの項目の文(auth の設定 account.texts から。部品は他のドメインの設定を読まない) */
const credentialTexts = () => {
  const { texts } = authConfig.account;
  return {
    emailLabel: texts.detailsEmailLabel,
    emailUnset: texts.detailsEmailUnset,
    passwordLabel: texts.detailsPasswordLabel,
    passwordChange: texts.detailsPasswordChange,
    passwordSet: texts.detailsPasswordSet,
    passwordNeedsEmail: texts.detailsPasswordNeedsEmail,
  };
};

export const { Screen: MyPageAccountScreen, generateMetadata } = createScreen({
  load: loadMyPageAccountScreen,
  render: ({ user, credentialSummary, passwordOpen }) => (
    <>
      <UserPageTitle srOnly>{userConfig.account.texts.title}</UserPageTitle>
      <AccountDetails user={user} credentialSummary={credentialSummary} credentialTexts={credentialTexts()} passwordOpen={passwordOpen} />
    </>
  ),
});
