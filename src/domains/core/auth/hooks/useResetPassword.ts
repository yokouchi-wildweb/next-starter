// src/domains/core/auth/hooks/useResetPassword.ts
//
// 再設定のリンクの着地(/password/reset?t=<値>)の公開 hook(auth.reset、D80 D65)。useForm(新しいパスワードと確認)と送信を持つ。
// リンクを使い切るのは送信の POST(POST /api/auth/password/reset)だけ(GET では使わない)。成功でサーバーが今の端末にセッションを出し直すので、
// refreshSession の後にリンクが運んだ行き先へ読み直す(休会中は /reactivate、行き先が無ければ "/")。完了の画面は挟まない。
// 使えないリンク(値が無い・400 link_invalid・404 account_not_found)は linkInvalid。既定の部品 ResetPassword はこれを呼んで描くだけ

"use client";

import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";
import { completePasswordReset } from "@/domains/core/auth/services/client/passwordReset";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";
import { reloadTo } from "@/lib/url";

import { ResetDefaultValues, ResetFormSchema, type ResetFormValues } from "./passwordReset/formEntities";

export type UseResetPasswordParams = {
  /** リンクの値(loader が ?t= から取り出す。無ければ null = 使えないリンク) */
  token: string | null;
};

const RESET_FAILED_MESSAGE = "パスワードの再設定に失敗しました";
const REACTIVATE_PATH = "/reactivate";
const DEFAULT_DESTINATION = "/";
const INVALID_LINK_CODES = new Set(["link_invalid", "account_not_found"]);

export function useResetPassword({ token }: UseResetPasswordParams) {
  const { refreshSession } = useAuthSession();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rejected, setRejected] = useState(false);
  const form = useForm<ResetFormValues>({ resolver: zodResolver(ResetFormSchema), defaultValues: ResetDefaultValues });

  const onSubmit = useCallback(
    async ({ password }: ResetFormValues) => {
      if (!token || isSubmitting) return;
      form.clearErrors("root");
      setIsSubmitting(true);
      try {
        const result = await completePasswordReset({ token, password });
        await refreshSession();
        // 利用者が替わる: ページの読み直し(D139)
        reloadTo(result.requiresReactivation ? REACTIVATE_PATH : (result.destination ?? DEFAULT_DESTINATION));
      } catch (error) {
        const { code } = signupErrorOf(error);
        if (code && INVALID_LINK_CODES.has(code)) {
          setRejected(true);
        } else {
          form.setError("root", { type: "server", message: err(error, RESET_FAILED_MESSAGE) });
        }
        setIsSubmitting(false);
      }
    },
    [token, isSubmitting, form, refreshSession],
  );

  return {
    form,
    onSubmit,
    isSubmitting,
    /** 使えないリンク(値が無い・使用済み・期限切れ・送った後にパスワードを持たなくなった) */
    linkInvalid: token === null || rejected,
    rootErrorMessage: form.formState.errors.root?.message ?? null,
  } as const;
}
