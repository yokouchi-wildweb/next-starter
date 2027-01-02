// src/domains/core/auth/hooks/useChangeOwnPassword.ts
//
// マイページのパスワードの変更の公開 hook(auth.account、02-7)。useForm(今のパスワード・新しいパスワードと確認)→ POST /api/me/password/change。
// 今のパスワードはそのまま送り、サーバーがハッシュで確かめる。
// 成功でサーバーが全セッションを失効させ今の端末へ出し直す → refreshSession の後に done。既定の部品 EditPassword(mode change)が描く

"use client";

import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { authConfig } from "@/domains/core/auth/config";
import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";
import { changeOwnPassword } from "@/domains/core/auth/services/client/account";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";

import { ChangePasswordDefaultValues, ChangePasswordFormSchema, type ChangePasswordFormValues } from "./account/formEntities";

export function useChangeOwnPassword() {
  const { refreshSession } = useAuthSession();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const form = useForm<ChangePasswordFormValues>({ resolver: zodResolver(ChangePasswordFormSchema), defaultValues: ChangePasswordDefaultValues });

  const wrongPassword = useCallback(
    () => form.setError("currentPassword", { type: "server", message: authConfig.account.texts.passwordWrongCurrent }),
    [form],
  );

  const onSubmit = useCallback(
    async ({ currentPassword, newPassword }: ChangePasswordFormValues) => {
      if (isSubmitting) return;
      form.clearErrors("root");
      setIsSubmitting(true);
      try {
        await changeOwnPassword({ currentPassword, newPassword });
        await refreshSession();
        setDone(true);
      } catch (error) {
        const { code } = signupErrorOf(error);
        if (code === "wrong_password") wrongPassword();
        else form.setError("root", { type: "server", message: err(error, authConfig.account.texts.passwordChangeFailed) });
      } finally {
        setIsSubmitting(false);
      }
    },
    [form, isSubmitting, refreshSession, wrongPassword],
  );

  return { form, onSubmit, isSubmitting, done, rootErrorMessage: form.formState.errors.root?.message ?? null } as const;
}
