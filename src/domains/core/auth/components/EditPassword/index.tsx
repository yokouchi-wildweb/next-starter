// src/domains/core/auth/components/EditPassword/index.tsx
// マイページのパスワードの設定・変更のセクションコンテナ(auth.account、02-7)。処理は公開 hook、ここは描くだけ。
// - mode set: パスワードを持たない人が足す(useSetOwnPassword)
// - mode change: 今のパスワードで変える(useChangeOwnPassword。持ち方 holder で確かめ方が変わる、本人の画面は同じ)
// パスワードの決まりは本登録・再設定と同じ。済んだら同じ画面に完了の表示とアカウントへの道。
// 見出しと戻る(user の AccountPageHeader)は画面が置く。文言は設定 authConfig.account.texts

"use client";

import { CheckCircleIcon } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import { authConfig } from "@/domains/core/auth/config";
import { useChangeOwnPassword } from "@/domains/core/auth/hooks/useChangeOwnPassword";
import { useSetOwnPassword } from "@/domains/core/auth/hooks/useSetOwnPassword";
import type { PasswordHolderKind } from "@/domains/core/auth/services/client/credentialSummary";
import { AppForm, ControlledField, ControlledPasswordInput } from "@/lib/formSuite";

export type EditPasswordProps =
  | { mode: "set" }
  | {
      mode: "change";
      /** パスワードの持ち方(資格の要約の passwordHolder) */
      holder: PasswordHolderKind;
      /** 本人のメールアドレス */
      email: string;
    };

const ACCOUNT_PATH = "/mypage/account";

function Done({ message }: { message: string }) {
  return (
    <Stack gap="md" className="text-center" data-slot="password-done">
      <Flex justify="center">
        <Flex align="center" justify="center" className="h-12 w-12 rounded-full bg-success/15">
          <CheckCircleIcon className="h-6 w-6 text-success-text" />
        </Flex>
      </Flex>
      <Para weight="medium" align="center" className="my-0">
        {message}
      </Para>
      <Button asChild className="w-full">
        <Link href={ACCOUNT_PATH}>{authConfig.account.texts.passwordBackLabel}</Link>
      </Button>
    </Stack>
  );
}

function RootError({ message }: { message: string | null }) {
  return message ? (
    <Para tone="destructive" size="sm" className="my-0">
      {message}
    </Para>
  ) : null;
}

const fieldLabel = (text: string) => <Span size="sm" weight="medium">{text}</Span>;

function SetPasswordForm() {
  const { form, onSubmit, isSubmitting, done, rootErrorMessage } = useSetOwnPassword();
  const { texts } = authConfig.account;
  if (done) return <Done message={texts.passwordSetDone} />;
  return (
    <AppForm methods={form} onSubmit={onSubmit} pending={isSubmitting} className="flex flex-col gap-4" noValidate>
      <ControlledField
        control={form.control}
        name="password"
        label={fieldLabel(texts.passwordLabel)}
        renderInput={(field) => <ControlledPasswordInput field={field} required placeholder={texts.passwordPlaceholder} autoComplete="new-password" />}
      />
      <ControlledField
        control={form.control}
        name="passwordConfirmation"
        label={fieldLabel(texts.passwordConfirmLabel)}
        renderInput={(field) => (
          <ControlledPasswordInput field={field} required placeholder={texts.passwordConfirmPlaceholder} autoComplete="new-password" />
        )}
      />
      <RootError message={rootErrorMessage} />
      <Button type="submit" loading={isSubmitting} className="w-full">
        {texts.passwordSetSubmitLabel}
      </Button>
    </AppForm>
  );
}

function ChangePasswordForm({ holder, email }: { holder: PasswordHolderKind; email: string }) {
  const { form, onSubmit, isSubmitting, done, rootErrorMessage } = useChangeOwnPassword({ holder, email });
  const { texts } = authConfig.account;
  if (done) return <Done message={texts.passwordChangeDone} />;
  return (
    <AppForm methods={form} onSubmit={onSubmit} pending={isSubmitting} className="flex flex-col gap-4" noValidate>
      <ControlledField
        control={form.control}
        name="currentPassword"
        label={fieldLabel(texts.passwordCurrentLabel)}
        renderInput={(field) => <ControlledPasswordInput field={field} required autoComplete="current-password" />}
      />
      <ControlledField
        control={form.control}
        name="newPassword"
        label={fieldLabel(texts.passwordNewLabel)}
        renderInput={(field) => <ControlledPasswordInput field={field} required placeholder={texts.passwordPlaceholder} autoComplete="new-password" />}
      />
      <ControlledField
        control={form.control}
        name="newPasswordConfirmation"
        label={fieldLabel(texts.passwordNewConfirmLabel)}
        renderInput={(field) => (
          <ControlledPasswordInput field={field} required placeholder={texts.passwordConfirmPlaceholder} autoComplete="new-password" />
        )}
      />
      <RootError message={rootErrorMessage} />
      <Button type="submit" loading={isSubmitting} className="w-full">
        {texts.passwordChangeSubmitLabel}
      </Button>
    </AppForm>
  );
}

export function EditPassword(props: EditPasswordProps) {
  return (
    <Block className="rounded-xl border border-border bg-card p-5 shadow-sm">
      {props.mode === "set" ? <SetPasswordForm /> : <ChangePasswordForm holder={props.holder} email={props.email} />}
    </Block>
  );
}
