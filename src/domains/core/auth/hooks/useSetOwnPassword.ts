// src/domains/core/auth/hooks/useSetOwnPassword.ts
//
// パスワードを持たない人(外部ログインだけの人)がマイページでパスワードを足す公開 hook(auth.account、D89 D101)。
// useForm(新しいパスワードと確認)→ POST /api/me/password/set。セッションは触らない。成功で done(同じ画面に完了の表示)。
// 誤り(もう持つ・メールが無い・同じメールのアカウントがほかの人の物)は rootErrorMessage。既定の部品 EditPassword(mode set)が描く

"use client";

import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { authConfig } from "@/domains/core/auth/config";
import { setOwnPassword } from "@/domains/core/auth/services/client/account";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";

import { SetPasswordDefaultValues, SetPasswordFormSchema, type SetPasswordFormValues } from "./account/formEntities";

/** 誤りの code ごとの文(設定 authConfig.account.texts) */
const errorMessages = (): Readonly<Record<string, string>> => {
  const { texts } = authConfig.account;
  return { password_exists: texts.passwordExists, email_required: texts.passwordEmailRequired, account_taken: texts.passwordAccountTaken };
};

export function useSetOwnPassword() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const form = useForm<SetPasswordFormValues>({ resolver: zodResolver(SetPasswordFormSchema), defaultValues: SetPasswordDefaultValues });

  const onSubmit = useCallback(
    async ({ password }: SetPasswordFormValues) => {
      if (isSubmitting) return;
      form.clearErrors("root");
      setIsSubmitting(true);
      try {
        await setOwnPassword(password);
        setDone(true);
      } catch (error) {
        const { code } = signupErrorOf(error);
        form.setError("root", { type: "server", message: (code && errorMessages()[code]) || err(error, authConfig.account.texts.passwordSetFailed) });
      } finally {
        setIsSubmitting(false);
      }
    },
    [form, isSubmitting],
  );

  return { form, onSubmit, isSubmitting, done, rootErrorMessage: form.formState.errors.root?.message ?? null } as const;
}
