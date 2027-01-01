// src/domains/core/auth/components/SignupContinue/index.tsx
// 新規登録のリンクの着地のセクションコンテナ(/auth/continue?k=signup、D65): 開いただけではリンクを使わず、『続ける』を押した時だけ使う。
// 処理は公開 hook useSignupLinkContinue。結果は同じ画面に: 使えないリンク(最初へ戻る)/ 本登録済み(SignupGuidance と『ログインはこちら』、D187)/
// 退会者を断る(WithdrawnRefusal)。文言は設定 authConfig.signup.texts

"use client";

import { Button } from "@/components/Button/Button";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { LoginLinkButton } from "@/domains/core/auth/components/common/LoginLinkButton";
import { SignupGuidance } from "@/domains/core/auth/components/SignupGuidance";
import { WithdrawnRefusal } from "@/domains/core/auth/components/WithdrawnRefusal";
import { authConfig } from "@/domains/core/auth/config";
import { useSignupLinkContinue } from "@/domains/core/auth/hooks/useSignupLinkContinue";

export type SignupContinueProps = {
  /** リンクの値(URL の t、無ければ null = 使えないリンク) */
  token: string | null;
};

export function SignupContinue({ token }: SignupContinueProps) {
  const { continueLink, isContinuing, outcome } = useSignupLinkContinue(token);
  const { texts } = authConfig.signup;

  if (outcome?.kind === "registered") {
    return (
      <Stack gap="lg">
        <SignupGuidance means={outcome.means} providers={outcome.providers} />
        <LoginLinkButton />
      </Stack>
    );
  }
  if (outcome?.kind === "refused") {
    return <WithdrawnRefusal message={outcome.message} contactPath={outcome.contactPath} />;
  }
  if (outcome?.kind === "invalid") {
    return (
      <Stack gap="md" data-slot="signup-continue">
        <Para size="sm" className="my-0">
          {texts.linkInvalid}
        </Para>
        <Button variant="outline" asChild>
          <Link href="/signup">{texts.backToStartLabel}</Link>
        </Button>
      </Stack>
    );
  }

  return (
    <Stack gap="md" data-slot="signup-continue">
      <SecTitle as="h2" size="lg">
        {texts.continueTitle}
      </SecTitle>
      <Para size="sm" className="my-0">
        {texts.continueBody}
      </Para>
      {outcome?.kind === "error" && (
        <Para tone="destructive" size="sm" className="my-0">
          {outcome.message}
        </Para>
      )}
      <Button type="button" className="w-full justify-center" onClick={() => void continueLink()} loading={isContinuing}>
        {texts.continueLabel}
      </Button>
    </Stack>
  );
}
