// src/domains/core/auth/components/ForgotPassword/index.tsx
// 『パスワードを忘れた』の画面のセクションコンテナ(auth.reset、D79)。処理は公開 hook useForgotPassword、ここは描くだけ。
// 結果は同じ画面に: sent = 宛先を入れた案内 / notFound = 『このメールアドレスのアカウントはありません』と新規登録への道(その場で、D79)。
// 文言は authConfig.passwordReset.texts(アカウントが無い文は authConfig.login.texts.failures)

"use client";

import { ArrowLeft, CheckCircle, Mail } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Section } from "@/components/Layout/Section";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { Span } from "@/components/TextBlocks/Span";
import { authConfig } from "@/domains/core/auth/config";
import { useForgotPassword } from "@/domains/core/auth/hooks/useForgotPassword";
import { AppForm, ControlledField, ControlledTextInput } from "@/lib/formSuite";

export type ForgotPasswordProps = {
  /** 再設定の後に戻すサイト内のパス(loader が returnTo を検めて渡す。省略 = 再設定の既定) */
  destination?: string | null;
};

function BackToLogin() {
  return (
    <Block className="text-center">
      <Link href="/login" className="text-sm text-primary hover:underline">
        <ArrowLeft className="mr-1 inline h-4 w-4" />
        {authConfig.passwordReset.texts.backToLoginLabel}
      </Link>
    </Block>
  );
}

export function ForgotPassword({ destination }: ForgotPasswordProps) {
  const { form, onSubmit, isSubmitting, result, rootErrorMessage } = useForgotPassword({ destination });
  const { texts } = authConfig.passwordReset;

  if (result?.kind === "sent") {
    return (
      <Section id="forgot-password" className="w-full">
        <Stack gap="lg" className="text-center" data-slot="forgot-sent">
          <Flex justify="center">
            <Flex align="center" justify="center" className="h-16 w-16 rounded-full bg-success/15">
              <CheckCircle className="h-8 w-8 text-success-text" />
            </Flex>
          </Flex>
          <Stack gap="xs">
            <SecTitle size="xl" weight="semiBold" align="inherit">
              {texts.sentTitle}
            </SecTitle>
            <Para align="center" size="sm" tone="muted" className="break-all">
              {texts.sentBody.replace("{email}", result.email)}
            </Para>
          </Stack>
          <BackToLogin />
        </Stack>
      </Section>
    );
  }

  return (
    <Section id="forgot-password" className="w-full">
      <Stack gap="lg">
        <Stack gap="xs">
          <SecTitle size="xl" weight="semiBold" align="inherit">
            {texts.forgotTitle}
          </SecTitle>
          <Para size="sm" tone="muted">
            {texts.forgotBody}
          </Para>
        </Stack>

        <AppForm methods={form} onSubmit={onSubmit} pending={isSubmitting} className="flex flex-col gap-6" noValidate>
          <ControlledField
            control={form.control}
            name="email"
            label={<Span size="sm" weight="medium">メールアドレス</Span>}
            renderInput={(field) => (
              <ControlledTextInput
                field={field}
                type="email"
                required
                autoComplete="email"
                placeholder="例）mail@example.com"
                leftIcon={<Mail className="size-4" />}
              />
            )}
          />
          {result?.kind === "notFound" && (
            <Stack gap="xs" role="alert" data-slot="forgot-not-found">
              <Para tone="destructive" size="sm" className="my-0">
                {authConfig.login.texts.failures.account_not_found}
              </Para>
              <Link href="/signup" className="text-sm text-primary hover:underline">
                {texts.notFoundSignupLabel}
              </Link>
            </Stack>
          )}
          {rootErrorMessage ? (
            <Para tone="destructive" size="sm">
              {rootErrorMessage}
            </Para>
          ) : null}
          <Button type="submit" loading={isSubmitting} className="w-full">
            {texts.forgotSubmitLabel}
          </Button>
        </AppForm>

        <BackToLogin />
      </Stack>
    </Section>
  );
}
