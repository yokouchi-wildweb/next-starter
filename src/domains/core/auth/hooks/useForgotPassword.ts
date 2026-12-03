// src/domains/core/auth/hooks/useForgotPassword.ts
//
// 『パスワードを忘れた』の画面の公開 hook(auth.reset、D79)。useForm・再設定のリンクの送信(POST /api/auth/password/forgot)までを持つ。
// 結果は同じ画面に出す: sent = 送った(宛先を見せる)/ notFound = パスワードを持つアカウントが無い(その場で文と新規登録への道、D79)。
// 送り直しが早い・宛先ごとの上限は form の誤り(文は authConfig.passwordReset.texts)。行き先(destination)はリンクの値が運ぶ(再設定の後にそこへ戻す)。
// 既定の部品 ForgotPassword はこれを呼んで描くだけ。契約 → src/domains/core/auth/API.md「公開 hook」

"use client";

import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { authConfig } from "@/domains/core/auth/config";
import { retryAfterSecondsOf, sendPasswordResetLink } from "@/domains/core/auth/services/client/passwordReset";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";

import { ForgotDefaultValues, ForgotFormSchema, type ForgotFormValues } from "./passwordReset/formEntities";

export type UseForgotPasswordParams = {
  /** 再設定の後に戻すサイト内のパス(loader が returnTo を検めて渡す。省略 = 再設定の既定) */
  destination?: string | null;
};

/** 送った結果(同じ画面に出す) */
export type ForgotPasswordResult = { kind: "sent"; email: string } | { kind: "notFound"; email: string };

const SEND_FAILED_MESSAGE = "パスワード再設定メールの送信に失敗しました";

export function useForgotPassword({ destination }: UseForgotPasswordParams = {}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<ForgotPasswordResult | null>(null);
  const form = useForm<ForgotFormValues>({ resolver: zodResolver(ForgotFormSchema), defaultValues: ForgotDefaultValues });

  const onSubmit = useCallback(
    async ({ email }: ForgotFormValues) => {
      if (isSubmitting) return;
      form.clearErrors("root");
      setIsSubmitting(true);
      const trimmed = email.trim();
      try {
        await sendPasswordResetLink({ email: trimmed, destination });
        setResult({ kind: "sent", email: trimmed });
      } catch (error) {
        const { code } = signupErrorOf(error);
        const { texts } = authConfig.passwordReset;
        if (code === "account_not_found") {
          setResult({ kind: "notFound", email: trimmed });
        } else if (code === "link_resend_too_soon") {
          const seconds = retryAfterSecondsOf(error);
          form.setError("root", { type: "server", message: texts.resendTooSoon.replace("{seconds}", String(seconds ?? 60)) });
        } else if (code === "link_email_limited") {
          form.setError("root", { type: "server", message: texts.emailLimited });
        } else {
          form.setError("root", { type: "server", message: err(error, SEND_FAILED_MESSAGE) });
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [destination, form, isSubmitting],
  );

  /** 結果を消して入力へ戻る(入れたメールは残す) */
  const reset = useCallback(() => setResult(null), []);

  return {
    form,
    onSubmit,
    isSubmitting,
    result,
    reset,
    rootErrorMessage: form.formState.errors.root?.message ?? null,
  } as const;
}
