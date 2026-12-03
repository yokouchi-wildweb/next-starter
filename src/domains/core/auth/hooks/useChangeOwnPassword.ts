// src/domains/core/auth/hooks/useChangeOwnPassword.ts
//
// マイページのパスワードの変更の公開 hook(auth.account、02-7)。useForm(今のパスワード・新しいパスワードと確認)→ POST /api/me/password/change。
// 今のパスワードの確かめ方は持ち方(資格の要約の passwordHolder)で決める:
// - own(自前の資格): currentPassword をそのまま送る(サーバーがハッシュで確かめる)
// - provider(選んだ実装のアカウント、Firebase など): 口 authClient で今のパスワードからログインし直し、そのトークンを currentIdToken で送る
//   (提供元が断れば今のパスワードの誤り。local の実装で signInWithPassword を呼ぶとアプリのセッションを作るので own では呼ばない)
// 成功でサーバーが全セッションを失効させ今の端末へ出し直す → refreshSession の後に done。既定の部品 EditPassword(mode change)が描く

"use client";

import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { authConfig } from "@/domains/core/auth/config";
import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";
import { changeOwnPassword } from "@/domains/core/auth/services/client/account";
import { getAuthClientOperations } from "@/domains/core/auth/services/client/authClientPort";
import type { PasswordHolderKind } from "@/domains/core/auth/services/client/credentialSummary";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { AuthCredentialRejectedError } from "@/lib/authBackend/client";
import { err } from "@/lib/errors";

import { ChangePasswordDefaultValues, ChangePasswordFormSchema, type ChangePasswordFormValues } from "./account/formEntities";

export type UseChangeOwnPasswordParams = {
  /** パスワードの持ち方(loader が資格の要約 passwordHolder から渡す) */
  holder: PasswordHolderKind;
  /** 本人のメールアドレス(provider の時に口 authClient でログインし直す名前) */
  email: string;
};


/** provider: 今のパスワードで提供元にログインし直したトークン(断られたら null) */
async function reauthenticatedToken(email: string, password: string): Promise<string | null> {
  try {
    const { idToken } = await getAuthClientOperations().signInWithPassword({ email, password });
    return idToken;
  } catch (error) {
    if (error instanceof AuthCredentialRejectedError) return null;
    throw error;
  }
}

export function useChangeOwnPassword({ holder, email }: UseChangeOwnPasswordParams) {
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
        if (holder === "provider") {
          const currentIdToken = await reauthenticatedToken(email, currentPassword);
          if (!currentIdToken) {
            wrongPassword();
            return;
          }
          await changeOwnPassword({ currentIdToken, newPassword });
        } else {
          await changeOwnPassword({ currentPassword, newPassword });
        }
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
    [holder, email, form, isSubmitting, refreshSession, wrongPassword],
  );

  return { form, onSubmit, isSubmitting, done, rootErrorMessage: form.formState.errors.root?.message ?? null } as const;
}
