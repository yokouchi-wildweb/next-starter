// src/domains/core/auth/components/Registration/index.tsx
// 本登録フォームのセクションコンテナ(/signup/register、auth.signupFlow)。処理は公開 hook useSignupRegistrationForm(登録の券の値を読む)。
// 券を読む間は読み込み中。券が使えない・本登録済み・退会者を断る は同じ画面に案内(本登録済みは文の下に『ログインはこちら』、D187)。進み具合の表示は設定 signup.showRegistrationSteps(段は入口によらず 1 本、今 = 本登録フォーム)

"use client";

import { Button } from "@/components/Button/Button";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { ScreenLoader } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
import { LoginLinkButton } from "@/domains/core/auth/components/common/LoginLinkButton";
import { SignupGuidance } from "@/domains/core/auth/components/SignupGuidance";
import { WithdrawnRefusal } from "@/domains/core/auth/components/WithdrawnRefusal";
import { authConfig } from "@/domains/core/auth/config";
import { useSignupRegistrationForm, type SignupConsentSlot } from "@/domains/core/auth/hooks/useSignupRegistrationForm";

import { SignupRegistrationForm } from "./Form";
import { RegistrationSteps } from "./RegistrationSteps";

export { InviteCodeField } from "./InviteCodeField";
export { RateLimitWarningModal } from "./RateLimitWarningModal";
export { RateLimitWarningContent } from "./RateLimitWarningContent";
export { RegistrationSteps } from "./RegistrationSteps";
export { SignupConsentFields, type SignupConsentFieldsProps } from "./SignupConsentFields";
export { SignupRegistrationForm } from "./Form";

export type RegistrationProps = {
  /** 開いている同意の差し込み(loader が signupConsentSlots で作る) */
  consentSlots: readonly SignupConsentSlot[];
};

export function Registration({ consentSlots }: RegistrationProps) {
  const registration = useSignupRegistrationForm({ consentSlots });
  const { view, isLoadingView, outcome } = registration;
  const { texts } = authConfig.signup;

  if (outcome?.kind === "registered") {
    return (
      <Stack gap="lg">
        <SignupGuidance means={outcome.means} providers={outcome.providers} />
        <LoginLinkButton />
      </Stack>
    );
  }
  if (outcome?.kind === "refused") return <WithdrawnRefusal message={outcome.message} contactPath={outcome.contactPath} />;
  if (outcome?.kind === "ticketInvalid") {
    return (
      <Stack gap="md">
        <Para size="sm" className="my-0">
          {outcome.message}
        </Para>
        <Button variant="outline" asChild>
          <Link href="/signup">{texts.backToStartLabel}</Link>
        </Button>
      </Stack>
    );
  }
  if (isLoadingView || !view) {
    return <ScreenLoader mode="local" className="min-h-[300px]" />;
  }

  return (
    <Stack gap="xl" className="pb-8">
      {authConfig.signup.showRegistrationSteps && <RegistrationSteps />}
      <SignupRegistrationForm registration={registration} />
    </Stack>
  );
}
