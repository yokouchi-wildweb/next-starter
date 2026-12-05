// src/domains/core/auth/components/ResetPassword/index.tsx
// 再設定のリンクの着地(/password/reset?t=<値>)のセクションコンテナ(auth.reset、D80 D65)。処理は公開 hook useResetPassword、ここは描くだけ。
// 新しいパスワードと確認を入れて『続ける』= リンクを使い切る POST(GET では使わない)。成功で今の端末にログインし、リンクが運んだ行き先へ移る(完了の画面は無い)。
// 使えないリンクは案内と送り直しへの道(送り直しの /forgot-password は設定 userEmailPassword が true の時だけ、D141)。文言は authConfig.passwordReset.texts

"use client";

import { AlertCircle } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Section } from "@/components/Layout/Section";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { Span } from "@/components/TextBlocks/Span";
import { authConfig } from "@/domains/core/auth/config";
import { useResetPassword } from "@/domains/core/auth/hooks/useResetPassword";
import { AppForm, ControlledField, ControlledPasswordInput } from "@/lib/formSuite";

export type ResetPasswordProps = {
  /** リンクの値(loader が ?t= から取り出す。無ければ null = 使えないリンク) */
  token: string | null;
};

export function ResetPassword({ token }: ResetPasswordProps) {
  const { form, onSubmit, isSubmitting, linkInvalid, rootErrorMessage } = useResetPassword({ token });
  const { texts } = authConfig.passwordReset;

  if (linkInvalid) {
    return (
      <Section id="reset-password" className="w-full">
        <Stack gap="lg" className="text-center" data-slot="reset-link-invalid">
          <Flex justify="center">
            <Flex align="center" justify="center" className="h-16 w-16 rounded-full bg-destructive/10">
              <AlertCircle className="h-8 w-8 text-destructive-text" />
            </Flex>
          </Flex>
          <Para align="center" size="sm" tone="muted">
            {texts.linkInvalid}
          </Para>
          {authConfig.userEmailPassword && (
            <Button variant="outline" asChild className="w-full">
              <Link href="/forgot-password">{texts.retryLabel}</Link>
            </Button>
          )}
        </Stack>
      </Section>
    );
  }

  return (
    <Section id="reset-password" className="w-full">
      <Stack gap="lg">
        <Stack gap="xs">
          <SecTitle size="xl" weight="semiBold" align="inherit">
            {texts.resetTitle}
          </SecTitle>
          <Para size="sm" tone="muted">
            {texts.resetBody}
          </Para>
        </Stack>

        <AppForm methods={form} onSubmit={onSubmit} pending={isSubmitting} className="flex flex-col gap-6" noValidate>
          <ControlledField
            control={form.control}
            name="password"
            label={<Span size="sm" weight="medium">新しいパスワード</Span>}
            renderInput={(field) => (
              <ControlledPasswordInput field={field} required placeholder="8文字以上" autoComplete="new-password" />
            )}
          />
          <ControlledField
            control={form.control}
            name="passwordConfirmation"
            label={<Span size="sm" weight="medium">新しいパスワード(確認)</Span>}
            renderInput={(field) => (
              <ControlledPasswordInput field={field} required placeholder="同じパスワードを入力" autoComplete="new-password" />
            )}
          />
          {rootErrorMessage ? (
            <Para tone="destructive" size="sm">
              {rootErrorMessage}
            </Para>
          ) : null}
          <Button type="submit" loading={isSubmitting} className="w-full">
            {texts.resetSubmitLabel}
          </Button>
        </AppForm>
      </Stack>
    </Section>
  );
}
