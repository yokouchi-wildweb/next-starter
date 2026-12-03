// src/domains/core/auth/components/Registration/Form.tsx
// 本登録フォームの部品(登録の券の値で描く、D63 D76 D89 D109 D110)。入力・送信の処理は呼び手が渡す hook の戻り値(useSignupRegistrationForm)。
// - 退会者の戻り: 頭に再開の案内と、消えて戻らない物(lostOnRejoin)
// - メールは表示だけ(書き換えさせない)/ 名前 / パスワード(メールで登録する時だけ、double なら確認も)
// - 規約の同意(同意を取る文書の版を添える)/ 同意の差し込み(開いた項目ごとに 1 つのチェック、既定は外れ、規約とは別)
// 文言は設定 authConfig.signup.texts

"use client";

import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Block } from "@/components/Layout/Block";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import { authConfig } from "@/domains/auth/config";
import { REGISTRATION_ROLES } from "@/domains/core/auth/constants/registration";
import type { useSignupRegistrationForm } from "@/domains/core/auth/hooks/useSignupRegistrationForm";
import { RoleProfileFields, RoleSelector } from "@/domains/core/userProfile/components/common";
import { useGate } from "@/featureGate/client";
import {
  AppForm,
  ControlledField,
  ControlledPasswordInput,
  ControlledSingleCardCheckbox,
  ControlledTextInput,
} from "@/lib/formSuite";
import { RecaptchaBadge, RecaptchaV2Challenge } from "@/lib/recaptcha";

import { InviteCodeField } from "./InviteCodeField";
import { RateLimitWarningModal } from "./RateLimitWarningModal";

export type SignupRegistrationFormProps = {
  /** useSignupRegistrationForm の戻り値(券の値を読み終えた後) */
  registration: ReturnType<typeof useSignupRegistrationForm>;
};

/** 同意を取る文書の表示名(legal の文書の名前 → 画面の名前。知らない名前はそのまま) */
const DOCUMENT_LABELS: Readonly<Record<string, string>> = { terms: "利用規約", privacyPolicy: "プライバシーポリシー" };

export function SignupRegistrationForm({ registration }: SignupRegistrationFormProps) {
  const showInviteCode = useGate().enabled("referral");
  const {
    view,
    form,
    onSubmit,
    isSubmitting,
    rootErrorMessage,
    passwordConfirmationRequired,
    consentSlots,
    selectedRole,
    profiles,
    inviteCodeState,
    recaptchaV2,
    rateLimitWarning,
  } = registration;
  const { texts } = authConfig.signup;
  if (!view) return null;

  const versions = view.consents.map((consent) => `${DOCUMENT_LABELS[consent.document] ?? consent.document} ${consent.version}`).join("・");

  return (
    <AppForm methods={form} onSubmit={onSubmit} pending={isSubmitting} className="flex flex-col gap-4" noValidate>
      {view.rejoin && (
        <Block className="rounded-md border border-muted-foreground/40" padding="md" data-slot="signup-rejoin">
          <Stack gap="xs">
            <Span size="sm" weight="medium">
              {texts.rejoinTitle}
            </Span>
            {view.lostOnRejoin.length > 0 && (
              <>
                <Para size="sm" className="my-0">
                  {texts.rejoinBody}
                </Para>
                {view.lostOnRejoin.map((item) => (
                  <Para key={item} size="sm" className="my-0">
                    ・{item}
                  </Para>
                ))}
              </>
            )}
          </Stack>
        </Block>
      )}

      {authConfig.signup.showRoleSelection && (
        <RoleSelector
          control={form.control}
          name="role"
          categories={["user"]}
          selectableRoles={REGISTRATION_ROLES}
          showDescription
          label="アカウントタイプ"
        />
      )}

      {view.email && (
        <Stack gap="xs">
          <Span size="sm" weight="medium">
            メールアドレス
          </Span>
          <Input value={view.email} readOnly type="email" aria-label="メールアドレス" />
        </Stack>
      )}
      {view.provider && (
        <Para size="sm" tone="muted" className="my-0">
          {view.provider.label}で登録します
        </Para>
      )}

      <ControlledField
        control={form.control}
        name="name"
        label="表示名"
        required
        renderInput={(field) => <ControlledTextInput field={field} required placeholder="" autoComplete="name" />}
      />

      {view.needsPassword && (
        <ControlledField
          control={form.control}
          name="password"
          label="パスワード"
          required
          renderInput={(field) => (
            <ControlledPasswordInput field={field} required placeholder="8文字以上" autoComplete="new-password" />
          )}
        />
      )}
      {passwordConfirmationRequired && (
        <ControlledField
          control={form.control}
          name="passwordConfirmation"
          label="パスワード（確認）"
          required
          renderInput={(field) => (
            <ControlledPasswordInput field={field} required placeholder="同じパスワードを入力" autoComplete="new-password" />
          )}
        />
      )}

      <RoleProfileFields methods={form} role={selectedRole} profiles={profiles} tag="registration" wrapperClassName="flex flex-col gap-4" />

      {showInviteCode && <InviteCodeField control={form.control} state={inviteCodeState} />}

      <ControlledField
        control={form.control}
        name="agreeToTerms"
        renderInput={(field) => <ControlledSingleCardCheckbox field={field} label={texts.termsAgreement} />}
      />
      {versions && (
        <Para size="xs" tone="muted" className="my-0">
          {versions}
        </Para>
      )}

      {consentSlots.map((slot) => (
        <ControlledField
          key={slot.name}
          control={form.control}
          name={`consents.${slot.name}`}
          renderInput={(field) => <ControlledSingleCardCheckbox field={field} label={slot.label} />}
        />
      ))}

      {rootErrorMessage ? (
        <Para tone="destructive" size="sm">
          {rootErrorMessage}
        </Para>
      ) : null}

      <RecaptchaBadge />

      <Button type="submit" className="w-full justify-center" loading={isSubmitting}>
        {texts.registerSubmitLabel}
      </Button>

      {recaptchaV2.siteKey && (
        <RecaptchaV2Challenge open={recaptchaV2.open} onClose={recaptchaV2.onClose} onVerify={recaptchaV2.onVerify} siteKey={recaptchaV2.siteKey} />
      )}
      <RateLimitWarningModal open={rateLimitWarning.open} onOpenChange={rateLimitWarning.onOpenChange} />
    </AppForm>
  );
}
