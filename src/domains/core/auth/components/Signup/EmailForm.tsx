// src/domains/core/auth/components/Signup/EmailForm.tsx
// 新規登録・事前登録のメールの form の部品(auth.signupFlow、D86 D91 (e))。処理は公開 hook useSignupStart、ここは描くだけ。
// 送った結果は同じ画面に: sent = 宛先を入れた案内と『メールアドレスの入力に戻る』/ registered = SignupGuidance(手段ごとの文だけ)/
// refused = 管理者が削除したメールを断る(WithdrawnRefusal、文言と問い合わせの道はサーバーの応答、D122)

"use client";

import { Mail } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { Span } from "@/components/TextBlocks/Span";
import { SignupGuidance } from "@/domains/core/auth/components/SignupGuidance";
import { WithdrawnRefusal } from "@/domains/core/auth/components/WithdrawnRefusal";
import { authConfig } from "@/domains/core/auth/config";
import { useSignupStart } from "@/domains/core/auth/hooks/useSignupStart";
import { AppForm, ControlledField, ControlledTextInput } from "@/lib/formSuite";
import { RecaptchaBadge, RecaptchaV2Challenge } from "@/lib/recaptcha";

export type SignupEmailFormProps = {
  /** 入口: signup(/signup)| entry(/entry の事前登録)。文言も入口で分ける */
  entry: "signup" | "entry";
  /** 登録の後に移るサイト内のパス(省略 = ようこその既定) */
  destination?: string;
};

export function SignupEmailForm({ entry, destination }: SignupEmailFormProps) {
  const { form, onSubmit, isSubmitting, result, reset, rootErrorMessage, recaptchaV2 } = useSignupStart({ entry, destination });
  const { texts } = authConfig.signup;

  if (result?.kind === "sent") {
    const body = entry === "entry" ? texts.entrySentBody : texts.sentBody;
    return (
      <Stack gap="md" data-slot="signup-sent">
        <SecTitle as="h2" size="lg">
          {texts.sentTitle}
        </SecTitle>
        <Para size="sm" className="my-0 break-all">
          {body.replace("{email}", result.email)}
        </Para>
        <Button type="button" variant="outline" onClick={reset}>
          {texts.sentRetryLabel}
        </Button>
      </Stack>
    );
  }

  if (result?.kind === "refused") {
    return (
      <Stack gap="md" data-slot="signup-refused">
        <WithdrawnRefusal message={result.message} contactPath={result.contactPath} />
        <Button type="button" variant="ghost" onClick={reset}>
          {texts.sentRetryLabel}
        </Button>
      </Stack>
    );
  }

  if (result?.kind === "registered") {
    return (
      <Stack gap="md">
        <SignupGuidance means={result.means} providers={result.providers} />
        <Button type="button" variant="ghost" onClick={reset}>
          {texts.sentRetryLabel}
        </Button>
      </Stack>
    );
  }

  return (
    <Block>
      {/* 欄 1 つの form: Enter でもボタンと同じに送る(AppForm の既定は Enter の送信を止める) */}
      <AppForm methods={form} onSubmit={onSubmit} pending={isSubmitting} preventSubmitOnEnter={false} className="flex flex-col gap-4" noValidate>
        <ControlledField
          control={form.control}
          name="email"
          label={<Span size="sm" weight="medium">{texts.startEmailLabel}</Span>}
          renderInput={(field) => (
            <ControlledTextInput
              field={field}
              type="email"
              required
              autoComplete="email"
              placeholder="example@example.com"
              leftIcon={<Mail className="size-4" />}
            />
          )}
        />
        {rootErrorMessage ? (
          <Para tone="destructive" size="sm">
            {rootErrorMessage}
          </Para>
        ) : null}
        <RecaptchaBadge />
        <Button type="submit" loading={isSubmitting} className="w-full justify-center">
          {entry === "entry" ? texts.entrySubmitLabel : texts.startSubmitLabel}
        </Button>
      </AppForm>
      {recaptchaV2.siteKey && (
        <RecaptchaV2Challenge open={recaptchaV2.open} onClose={recaptchaV2.onClose} onVerify={recaptchaV2.onVerify} siteKey={recaptchaV2.siteKey} />
      )}
    </Block>
  );
}
