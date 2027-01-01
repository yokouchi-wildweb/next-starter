// src/domains/core/auth/hooks/useSignupStart.ts
//
// 新規登録の最初の画面(/signup)と事前登録(/entry)のメールの form の公開 hook(auth.signupFlow、D41 D86 D91 (e))。
// useForm・reCAPTCHA v3 / v2 の再送・確かめのリンクの送信(POST /api/auth/links/signup)までを持つ。
// 結果は同じ画面に出す: sent = 送った(宛先を見せる)/ registered = 本登録済み(手段: password = パスワードでログイン / providers = その提供元で)/
// refused = 管理者が削除したメール(403 email_unavailable、D122: 送らず、文言と問い合わせの道)。
// 行き先(destination)はリンクの値が運び、案内から最初へ戻っても保つ(reset() は結果を消すだけ)。
// 既定の部品 SignupEmailForm はこれを呼んで描くだけ。契約 → src/domains/core/auth/API.md「公開 hook」

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { sendSignupLink, signupErrorOf, type SignupGuidance, type SignupLinkEntry } from "@/domains/core/auth/services/client/signup";
import { err } from "@/lib/errors";
import { getRecaptchaToken, isV2ChallengeRequired, RECAPTCHA_ACTIONS, useRecaptcha, useRecaptchaV2Challenge } from "@/lib/recaptcha";

import { DefaultValues, FormSchema, type FormValues } from "./signup/emailSendFormEntities";

export type SignupEmailFormValues = FormValues;

export type UseSignupStartParams = {
  /** 入口: signup(/signup)| entry(/entry の事前登録) */
  entry: SignupLinkEntry;
  /** 登録の後に移るサイト内のパス(省略 = ようこその既定) */
  destination?: string;
};

/** 送った結果(同じ画面に出す) */
export type SignupStartResult =
  | { kind: "sent"; email: string }
  | ({ kind: "registered"; email: string } & SignupGuidance)
  | { kind: "refused"; email: string; message: string; contactPath: string | null };

const SEND_FAILED_MESSAGE = "メールの送信に失敗しました";

export function useSignupStart({ entry, destination }: UseSignupStartParams) {
  const { executeRecaptcha } = useRecaptcha();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<SignupStartResult | null>(null);
  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: DefaultValues });
  const { challengeState, handleV2ChallengeRequired, handleV2Verify, closeChallenge, hasV2Token } = useRecaptchaV2Challenge();
  // v2 の後に自動で送り直す宛先
  const pendingEmailRef = useRef<string | null>(null);

  const send = useCallback(
    async (email: string, tokens: { recaptchaToken?: string; recaptchaV2Token?: string }) => {
      const sent = await sendSignupLink({ email, entry, ...(destination ? { destination } : {}) }, tokens);
      setResult(sent.status === "sent" ? { kind: "sent", email } : { kind: "registered", email, means: sent.means, providers: sent.providers });
    },
    [entry, destination],
  );

  const fail = useCallback(
    (error: unknown, email: string) => {
      if (isV2ChallengeRequired(error)) {
        pendingEmailRef.current = email;
        handleV2ChallengeRequired(error);
        return;
      }
      const { code, details } = signupErrorOf(error);
      if (code === "email_unavailable") {
        setResult({ kind: "refused", email, message: err(error, ""), contactPath: typeof details?.contactPath === "string" ? details.contactPath : null });
        return;
      }
      form.setError("root", { type: "server", message: err(error, SEND_FAILED_MESSAGE) });
    },
    [form, handleV2ChallengeRequired],
  );

  // v2 の確かめが済んだら保留の宛先へ送り直す
  useEffect(() => {
    if (!hasV2Token || !pendingEmailRef.current) return;
    const email = pendingEmailRef.current;
    pendingEmailRef.current = null;
    setIsSubmitting(true);
    void send(email, { recaptchaV2Token: challengeState.v2Token ?? undefined })
      .catch((error: unknown) => fail(error, email))
      .finally(() => setIsSubmitting(false));
  }, [hasV2Token, challengeState.v2Token, send, fail]);

  const onSubmit = useCallback(
    async ({ email }: FormValues) => {
      form.clearErrors("root");
      setIsSubmitting(true);
      const trimmed = email.trim();
      try {
        const recaptchaToken = await getRecaptchaToken(executeRecaptcha, RECAPTCHA_ACTIONS.SEND_EMAIL_LINK);
        await send(trimmed, { recaptchaToken });
      } catch (error) {
        fail(error, trimmed);
      } finally {
        setIsSubmitting(false);
      }
    },
    [form, executeRecaptcha, send, fail],
  );

  /** 結果を消して入力へ戻る(行き先は保つ) */
  const reset = useCallback(() => {
    setResult(null);
    form.clearErrors("root");
  }, [form]);

  return {
    form,
    onSubmit,
    isSubmitting,
    result,
    reset,
    rootErrorMessage: form.formState.errors.root?.message ?? null,
    /** v2 チャレンジのモーダルに渡す値(siteKey が null の間は描かない) */
    recaptchaV2: { open: challengeState.isOpen, siteKey: challengeState.siteKey, onClose: closeChallenge, onVerify: handleV2Verify },
  } as const;
}
