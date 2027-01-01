// src/app/(user)/(auth)/signup/complete/_screen/SignupCompleteSection.tsx
// ようこその本文(既定 Screen 専用、契約外)。処理(遷移の守り・コンバージョン計測 1 回・行き先)は公開 hook useSignupComplete が持ち、
// この部品は見た目だけ。文言は設定 authConfig.signup.texts(入口 entry = /entry の事前登録は entryWelcome*、ほかは welcome*)。見た目を変える fork は同じルートの _components/ の Screen で hook を呼んで自分で描く
// (処理は写さない。この部品に引数は足さない)

"use client";

import { Link } from "@/components/Navigation/Link";

import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { ScreenLoader } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
import { authConfig } from "@/domains/core/auth/config";
import { useSignupComplete } from "@/domains/core/auth/hooks/useSignupComplete";

export function SignupCompleteSection() {
  const { isChecking, destination, entry } = useSignupComplete();
  const { texts } = authConfig.signup;
  const wording =
    entry === "entry"
      ? { title: texts.entryWelcomeTitle, body: texts.entryWelcomeBody, label: texts.entryWelcomeLabel }
      : { title: texts.welcomeTitle, body: texts.welcomeBody, label: texts.welcomeLabel };

  if (isChecking) {
    return <ScreenLoader mode="local" className="min-h-[300px]" />;
  }

  return (
    <>
      <UserPageTitle>{wording.title}</UserPageTitle>
      {/* 文言の "\n" で改行する */}
      <Para align="center" className="whitespace-pre-line">
        {wording.body}
      </Para>

      <Block>
        <Button asChild>
          <Link href={destination}>{wording.label}</Link>
        </Button>
      </Block>
    </>
  );
}
