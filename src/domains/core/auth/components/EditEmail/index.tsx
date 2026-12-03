// src/domains/core/auth/components/EditEmail/index.tsx
// マイページのメールアドレスの変更・登録のセクションコンテナ(auth.account、D81 D91 (f))。処理は公開 hook useEmailChange、ここは描くだけ。
// 新しいアドレスへ確かめのリンクを送り、リンクの『続ける』で切り替わる(今のアドレスはそれまで変わらない)。
// メールの無い人は『メールを登録』(同じ道)。送った後は宛先を入れた案内を同じ画面に出す。
// 見出しと戻る(user の AccountPageHeader)は画面が置く。文言は設定 authConfig.account.texts

"use client";

import { MailIcon } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import { authConfig } from "@/domains/core/auth/config";
import { useEmailChange } from "@/domains/core/auth/hooks/useEmailChange";
import { AppForm, ControlledField, ControlledTextInput } from "@/lib/formSuite";

export type EditEmailProps = {
  /** 今のメールアドレス(無ければ null = 『メールを登録』) */
  currentEmail: string | null;
};

const ACCOUNT_PATH = "/mypage/account";

export function EditEmail({ currentEmail }: EditEmailProps) {
  const { form, onSubmit, isSubmitting, sentTo, reset, rootErrorMessage } = useEmailChange();
  const { texts } = authConfig.account;
  const registering = currentEmail === null;

  return (
    <Block className="rounded-xl border border-border bg-card p-5 shadow-sm">
      {sentTo ? (
        <Stack gap="md" className="text-center" data-slot="email-change-sent">
          <Flex justify="center">
            <Flex align="center" justify="center" className="h-12 w-12 rounded-full bg-success/15">
              <MailIcon className="h-6 w-6 text-success-text" />
            </Flex>
          </Flex>
          <Stack gap="xs">
            <Para weight="medium" align="center" className="my-0">
              {texts.emailSentTitle}
            </Para>
            <Para size="sm" tone="muted" align="center" className="my-0 break-all">
              {texts.emailSentBody.replace("{email}", sentTo)}
            </Para>
          </Stack>
          <Stack gap="xs">
            <Button type="button" variant="outline" onClick={reset} className="w-full">
              {texts.emailRetryLabel}
            </Button>
            <Button variant="ghost" asChild className="w-full">
              <Link href={ACCOUNT_PATH}>{texts.backLabel}</Link>
            </Button>
          </Stack>
        </Stack>
      ) : (
        <AppForm methods={form} onSubmit={onSubmit} pending={isSubmitting} className="flex flex-col gap-4" noValidate>
          {!registering && (
            <Block>
              <Para size="sm" tone="muted" className="my-0">
                {texts.emailCurrentLabel}
              </Para>
              <Para size="sm" className="my-0 break-all">
                {currentEmail}
              </Para>
            </Block>
          )}
          <ControlledField
            control={form.control}
            name="email"
            label={<Span size="sm" weight="medium">{registering ? texts.emailRegisterLabel : texts.emailNewLabel}</Span>}
            renderInput={(field) => (
              <ControlledTextInput field={field} type="email" required autoComplete="email" placeholder={texts.emailPlaceholder} />
            )}
          />
          <Para size="xs" tone="muted" className="my-0">
            {registering ? texts.emailRegisterHint : texts.emailChangeHint}
          </Para>
          {rootErrorMessage ? (
            <Para tone="destructive" size="sm" className="my-0">
              {rootErrorMessage}
            </Para>
          ) : null}
          <Button type="submit" loading={isSubmitting} className="w-full">
            {texts.emailSubmitLabel}
          </Button>
        </AppForm>
      )}
    </Block>
  );
}
