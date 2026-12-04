// src/domains/core/auth/hooks/useSignupRegistrationForm.ts
//
// 本登録フォーム(/signup/register)の公開 hook(auth.signupFlow、D41 D63 D76 D77 D89 D109 D110)。
// - 登録の券の値を読む(GET /api/auth/signup/ticket、読む間は isLoadingView): メールは表示だけ・名前の初期値・パスワードの要否・
//   同意を取る文書の版(退会者の戻りも普通の登録と同じ形、D124)
// - form: name・password(+ 確認、double の時)・agreeToTerms・consents.<差し込みの名前>(既定 false)・role・profileData・inviteCode
// - 送信: reCAPTCHA v3(REGISTER)/ v2 の再送 → POST /api/auth/signup/submit → refreshSession → ようこそ(/signup/complete?next=<行き先>、入口 entry は &entry=entry、signupWelcomeHref)へ読み直し
//   (利用者が替わる)。429 は警告モーダル(silent は form の誤り)
// - 券が使えない・本登録済み・断る(退会者 withdrawn_refused・管理者が削除したメール email_unavailable、D122)は outcome で同じ画面に出す
// 既定の部品 Registration はこれを呼んで描くだけ。fork は同じ hook で自分の markup を描ける。契約 → src/domains/core/auth/API.md「公開 hook」

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import useSWR from "swr";

import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";
import { useInviteCodePrefill } from "@/domains/core/auth/hooks/useInviteCodePrefill";
import { useInviteCodeValidation } from "@/domains/core/auth/hooks/useInviteCodeValidation";
import { signupWelcomeHref } from "@/domains/core/auth/hooks/useSignupComplete";
import {
  fetchSignupTicket,
  guidanceOf,
  signupErrorOf,
  submitSignup,
  type SignupGuidance,
  type SignupSubmitPayload,
  type SignupTicketView,
} from "@/domains/core/auth/services/client/signup";
import { err, isHttpError } from "@/lib/errors";
import { getRecaptchaToken, isV2ChallengeRequired, RECAPTCHA_ACTIONS, useRecaptcha, useRecaptchaV2Challenge } from "@/lib/recaptcha";
import { issueToken, saveToken } from "@/lib/transitionGuard";
import { reloadTo } from "@/lib/url";

import { SIGNUP_TICKET_KEY } from "./keys";
import { isSilentRateLimit } from "./registration/isSilentRateLimit";
import { REGISTRATION_PROFILES } from "./registration/registrationProfiles";
import { buildSignupFormSchema, isDoubleMode, signupFormDefaults, type SignupFormValues } from "./registration/signupFormEntities";

export type { SignupFormValues } from "./registration/signupFormEntities";

/** 同意の差し込みの欄 1 つ(loader が開いた項目だけ渡す。label = 記録と同じ文) */
export type SignupConsentSlot = { name: string; label: string };

export type UseSignupRegistrationFormParams = {
  /** 開いている同意の差し込み(増設点 signupConsents の項目、register の loader が渡す) */
  consentSlots: readonly SignupConsentSlot[];
};

/** 券・相手の判断の結果(同じ画面に出す) */
export type SignupRegistrationOutcome =
  | { kind: "ticketInvalid"; message: string }
  | ({ kind: "registered" } & SignupGuidance)
  | { kind: "refused"; message: string; contactPath: string | null };

const REGISTRATION_FAILED_MESSAGE = "本登録の処理に失敗しました";

/** 券・相手の判断の誤りを outcome に(それ以外は null = form の誤りで見せる) */
function outcomeOf(error: unknown): SignupRegistrationOutcome | null {
  const { code, details } = signupErrorOf(error);
  if (code === "ticket_invalid") return { kind: "ticketInvalid", message: err(error, REGISTRATION_FAILED_MESSAGE) };
  if (code === "already_registered") return { kind: "registered", ...guidanceOf(details) };
  if (code === "withdrawn_refused" || code === "email_unavailable") {
    return { kind: "refused", message: err(error, ""), contactPath: typeof details?.contactPath === "string" ? details.contactPath : null };
  }
  return null;
}

export function useSignupRegistrationForm({ consentSlots }: UseSignupRegistrationFormParams) {
  const { data: view, error: viewError, isLoading: isLoadingView } = useSWR<SignupTicketView>(SIGNUP_TICKET_KEY, fetchSignupTicket, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
  const slotNames = useMemo(() => consentSlots.map((slot) => slot.name), [consentSlots]);

  // 形は券の値で決まる(パスワードの要否)。resolver は今の形を読む
  const schemaRef = useRef(buildSignupFormSchema({ needsPassword: false }));
  const resolver: Resolver<SignupFormValues> = useCallback(
    (values, context, options) => zodResolver(schemaRef.current)(values, context, options),
    [],
  );
  const form = useForm<SignupFormValues>({ resolver, defaultValues: signupFormDefaults("", slotNames) });

  // 券の値が届いたら形と初期値を合わせる(1 回)
  const appliedRef = useRef(false);
  useEffect(() => {
    if (!view || appliedRef.current) return;
    appliedRef.current = true;
    schemaRef.current = buildSignupFormSchema({ needsPassword: view.needsPassword });
    form.reset(signupFormDefaults(view.initialName, slotNames));
  }, [view, form, slotNames]);

  // 券を読めなかった時の outcome は viewError から作る(effect で state に写さない)。送信の outcome があればそれを見せる
  const viewOutcome = useMemo<SignupRegistrationOutcome | null>(
    () => (viewError ? (outcomeOf(viewError) ?? { kind: "ticketInvalid", message: err(viewError, REGISTRATION_FAILED_MESSAGE) }) : null),
    [viewError],
  );
  const [submitOutcome, setOutcome] = useState<SignupRegistrationOutcome | null>(null);
  const outcome = submitOutcome ?? viewOutcome;

  // 招待コード欄(適用の検証・招待リンクのプリフィル)
  const { state: inviteCodeState, assertInviteCodeSubmittable } = useInviteCodeValidation({ form });
  const { resolveInviteCodePayload } = useInviteCodePrefill({
    getInviteCode: () => form.getValues("inviteCode"),
    setInviteCode: (code) => {
      form.setValue("inviteCode", code);
      void inviteCodeState.apply(code);
    },
  });
  const selectedRole = useWatch({ control: form.control, name: "role" });

  const { executeRecaptcha } = useRecaptcha();
  const { refreshSession } = useAuthSession();
  const { challengeState, handleV2ChallengeRequired, handleV2Verify, closeChallenge, hasV2Token } = useRecaptchaV2Challenge();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showRateLimitWarning, setShowRateLimitWarning] = useState(false);
  const pendingPayloadRef = useRef<SignupSubmitPayload | null>(null);

  const toPayload = useCallback(
    (values: SignupFormValues): SignupSubmitPayload => {
      const consents = Object.fromEntries(slotNames.map((name) => [name, values.consents?.[name] === true]));
      return {
        name: values.name,
        ...(view?.needsPassword && values.password ? { password: values.password } : {}),
        agreeToTerms: true,
        ...(slotNames.length > 0 ? { consents } : {}),
        role: values.role,
        profileData: values.profileData,
        inviteCode: resolveInviteCodePayload(values.inviteCode),
      };
    },
    [slotNames, view?.needsPassword, resolveInviteCodePayload],
  );

  const send = useCallback(
    async (payload: SignupSubmitPayload, tokens: { recaptchaToken?: string; recaptchaV2Token?: string }) => {
      const result = await submitSignup(payload, tokens);
      await refreshSession();
      const href = signupWelcomeHref({ destination: result.destination, entry: view?.entry ?? "signup" });
      // ようこそは遷移の守り(useSignupComplete)が遷移トークンを求める。読み直しでも sessionStorage は残るので、移る前に置く
      saveToken(issueToken(href));
      reloadTo(href);
    },
    [refreshSession, view?.entry],
  );

  const fail = useCallback(
    (error: unknown, payload: SignupSubmitPayload) => {
      if (isV2ChallengeRequired(error)) {
        pendingPayloadRef.current = payload;
        handleV2ChallengeRequired(error);
        return;
      }
      const flowOutcome = outcomeOf(error);
      if (flowOutcome) {
        setOutcome(flowOutcome);
        return;
      }
      if (isHttpError(error) && error.status === 429 && !isSilentRateLimit(error)) {
        setShowRateLimitWarning(true);
        return;
      }
      form.setError("root", { type: "server", message: err(error, REGISTRATION_FAILED_MESSAGE) });
    },
    [form, handleV2ChallengeRequired],
  );

  // v2 の確かめが済んだら保留の内容で送り直す
  useEffect(() => {
    if (!hasV2Token || !pendingPayloadRef.current) return;
    const payload = pendingPayloadRef.current;
    pendingPayloadRef.current = null;
    setIsSubmitting(true);
    void send(payload, { recaptchaV2Token: challengeState.v2Token ?? undefined })
      .catch((error: unknown) => {
        fail(error, payload);
        setIsSubmitting(false);
      });
  }, [hasV2Token, challengeState.v2Token, send, fail]);

  const onSubmit = useCallback(
    async (values: SignupFormValues) => {
      form.clearErrors("root");
      // 未適用の招待コードを残したまま登録させない(サーバーでも判定する)
      if (!assertInviteCodeSubmittable(values.inviteCode)) return;
      const payload = toPayload(values);
      setIsSubmitting(true);
      try {
        const recaptchaToken = await getRecaptchaToken(executeRecaptcha, RECAPTCHA_ACTIONS.REGISTER);
        // 成功はページの読み直しで移る(isSubmitting は戻さない)
        await send(payload, { recaptchaToken });
      } catch (error) {
        fail(error, payload);
        setIsSubmitting(false);
      }
    },
    [form, assertInviteCodeSubmittable, toPayload, executeRecaptcha, send, fail],
  );

  return {
    /** 券の値(読む前・使えない時は undefined) */
    view,
    isLoadingView,
    outcome,
    form,
    onSubmit,
    isSubmitting,
    rootErrorMessage: form.formState.errors.root?.message ?? null,
    /** パスワード(確認)欄を出すか(メールで登録 && double モード) */
    passwordConfirmationRequired: Boolean(view?.needsPassword) && isDoubleMode,
    consentSlots,
    selectedRole,
    profiles: REGISTRATION_PROFILES,
    inviteCodeState,
    recaptchaV2: { open: challengeState.isOpen, siteKey: challengeState.siteKey, onClose: closeChallenge, onVerify: handleV2Verify },
    rateLimitWarning: { open: showRateLimitWarning, onOpenChange: setShowRateLimitWarning },
  } as const;
}
