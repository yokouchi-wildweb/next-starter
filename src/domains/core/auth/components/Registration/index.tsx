// src/domains/core/auth/components/Registration/index.tsx
// 本登録フォームのセクションコンテナ(/signup/register、auth.signupFlow)。処理は公開 hook useSignupRegistrationForm(登録の券の値を読む)。
// 券を読む間は読み込み中。券が使えない・本登録済み・退会者を断る は同じ画面に案内。進み具合の表示は設定 signup.showRegistrationSteps

"use client";

import { Button } from "@/components/Button/Button";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { ScreenLoader } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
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
export { SignupRegistrationForm } from "./Form";

/** 進み具合の表示の種類: email = メールで登録 / thirdParty = 外部の提供元で登録 */
export type RegistrationMethod = "email" | "thirdParty";

export type RegistrationProps = {
  /** 開いている同意の差し込み(loader が signupConsentSlots で作る) */
  consentSlots: readonly SignupConsentSlot[];
};

export function Registration({ consentSlots }: RegistrationProps) {
  const registration = useSignupRegistrationForm({ consentSlots });
  const { view, isLoadingView, outcome } = registration;
  const { texts } = authConfig.signup;

  if (outcome?.kind === "registered") return <SignupGuidance means={outcome.means} providers={outcome.providers} />;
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

  const method: RegistrationMethod = view.needsPassword ? "email" : "thirdParty";
  return (
    <Stack gap="xl" className="pb-8">
      {authConfig.signup.showRegistrationSteps && <RegistrationSteps method={method} currentStep={method === "email" ? 2 : 1} />}
      <SignupRegistrationForm registration={registration} />
    </Stack>
  );
}
