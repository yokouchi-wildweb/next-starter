// src/domains/core/auth/hooks/useEmailChange.ts
//
// マイページのメールの変更・登録の公開 hook(auth.account、D81 D91 (f))。useForm と確かめのリンクの送信(POST /api/me/email/change)を持つ。
// 今のアドレスはリンクの『続ける』まで変わらない。メールの無い人の『メールを登録』も同じ道。結果 sent(送った宛先)は同じ画面に出す。
// 誤り(今と同じ・ほかの人が使用中・送り直しが早い・宛先ごとの上限)は rootErrorMessage。既定の部品 EditEmail はこれを呼んで描くだけ

"use client";

import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { authConfig } from "@/domains/core/auth/config";
import { requestEmailChange } from "@/domains/core/auth/services/client/account";
import { retryAfterSecondsOf } from "@/domains/core/auth/services/client/passwordReset";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";

import { EmailDefaultValues, EmailFormSchema, type EmailFormValues } from "./account/formEntities";

export type UseEmailChangeParams = {
  /** 切り替えの後に移るサイト内のパス(省略 = /mypage/account) */
  destination?: string | null;
};

/** 誤りの code ごとの文(設定 authConfig.account.texts、送り直しの秒は {seconds}) */
const errorMessages = (): Readonly<Record<string, string>> => {
  const { texts } = authConfig.account;
  return {
    email_unchanged: texts.emailUnchanged,
    email_taken: texts.emailTaken,
    link_resend_too_soon: texts.emailResendTooSoon,
    link_email_limited: texts.emailLimited,
  };
};

export function useEmailChange({ destination }: UseEmailChangeParams = {}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<EmailFormValues>({ resolver: zodResolver(EmailFormSchema), defaultValues: EmailDefaultValues });

  const onSubmit = useCallback(
    async ({ email }: EmailFormValues) => {
      if (isSubmitting) return;
      form.clearErrors("root");
      setIsSubmitting(true);
      const trimmed = email.trim();
      try {
        await requestEmailChange({ email: trimmed, destination });
        setSentTo(trimmed);
      } catch (error) {
        const { code } = signupErrorOf(error);
        const template = code ? errorMessages()[code] : undefined;
        const message = template
          ? template.replace("{seconds}", String(retryAfterSecondsOf(error) ?? 60))
          : err(error, authConfig.account.texts.emailSendFailed);
        form.setError("root", { type: "server", message });
      } finally {
        setIsSubmitting(false);
      }
    },
    [destination, form, isSubmitting],
  );

  /** 送った結果を消して入力へ戻る */
  const reset = useCallback(() => setSentTo(null), []);

  return {
    form,
    onSubmit,
    isSubmitting,
    /** 確かめのリンクを送った宛先(送る前は null) */
    sentTo,
    reset,
    rootErrorMessage: form.formState.errors.root?.message ?? null,
  } as const;
}
