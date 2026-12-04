// src/domains/core/auth/services/client/signup.ts
// 新規登録の流れの client サービス(auth.signupFlow・auth.verificationLinks、指令 29 のルート)。
// - sendSignupLink: 確かめのリンクを送る(POST /api/auth/links/signup)。本登録済みなら送らず { status: registered } で手段を返す(D86)
// - continueSignupLink: リンクの着地の『続ける』(POST /api/auth/links/continue)。リンクを使い切り、登録の券の Cookie をルートが置く
// - fetchSignupTicket: 本登録フォームに出す値(GET /api/auth/signup/ticket、券の Cookie を読むだけ)
// - submitSignup: 本登録の送信(POST /api/auth/signup/submit)。成功でセッションの Cookie が置かれる
// 誤りは normalizeHttpError を通した HttpError(本文の code / details は signupErrorOf で読む)。428(reCAPTCHA v2 の要求)はそのまま投げ直す

"use client";

import axios from "axios";

import type { RegistrationInviteCodeResult } from "@/domains/core/auth/entities/registration";
import { isHttpError, normalizeHttpError } from "@/lib/errors";

/** 本登録済みの人の手段(D86): password = ログイン・再設定へ / providers = その提供元で / none = 手段が無い */
export type SignupGuidance = {
  means: "password" | "providers" | "none";
  providers: Array<{ name: string; label: string }>;
};

export type SignupLinkEntry = "signup" | "entry";

export type SendSignupLinkInput = {
  email: string;
  entry: SignupLinkEntry;
  /** 登録の後に移るサイト内のパス(リンクの値が運ぶ) */
  destination?: string;
};

export type SendSignupLinkResult = { status: "sent" } | ({ status: "registered" } & SignupGuidance);

export type RecaptchaTokens = {
  /** reCAPTCHA v3 トークン */
  recaptchaToken?: string;
  /** reCAPTCHA v2 トークン(v2 チャレンジの後の再送) */
  recaptchaV2Token?: string;
};

export type ContinueSignupLinkResult = { next: string; destination: string | null };

/** 本登録フォームの値(GET /api/auth/signup/ticket) */
export type SignupTicketView = {
  /** 確かめたメール(表示だけ) */
  email: string | null;
  entry: string;
  method: string;
  provider: { name: string; label: string } | null;
  initialName: string;
  /** 退会者の戻り */
  rejoin: boolean;
  /** 退会の時に消えて戻らない物 */
  lostOnRejoin: string[];
  /** パスワードの欄を出すか(メールで登録する時だけ) */
  needsPassword: boolean;
  /** 同意を取る文書と版と題名(題名 = 文書の題名、表示だけ) */
  consents: Array<{ document: string; version: string; title: string }>;
  destination: string | null;
};

export type SignupSubmitPayload = {
  name: string;
  password?: string;
  agreeToTerms: true;
  /** 同意の差し込み(増設点 signupConsents の項目の名前 → 値) */
  consents?: Record<string, unknown>;
  role?: string;
  profileData?: Record<string, unknown>;
  inviteCode?: string;
};

/** POST /api/auth/signup/submit の 200(users の行は返らない) */
export type SignupSubmitResult = {
  userId: string;
  destination: string;
  requiresReactivation: boolean;
  rejoin: boolean;
  /** 招待コードの適用の結果(無ければ null) */
  inviteCode: RegistrationInviteCodeResult | null;
};

/** 誤りの本文の code と details(無ければ null) */
export function signupErrorOf(error: unknown): { code: string | null; details: Record<string, unknown> | null } {
  if (!isHttpError(error)) return { code: null, details: null };
  const data = error.responseData as { code?: unknown; details?: unknown } | undefined;
  return {
    code: typeof data?.code === "string" ? data.code : null,
    details: data?.details && typeof data.details === "object" ? (data.details as Record<string, unknown>) : null,
  };
}

/** details から本登録済みの人の手段(無ければ none) */
export function guidanceOf(details: Record<string, unknown> | null): SignupGuidance {
  const means = details?.means === "password" || details?.means === "providers" ? details.means : "none";
  const providers = Array.isArray(details?.providers)
    ? (details.providers as Array<{ name?: unknown; label?: unknown }>)
        .filter((item) => typeof item.name === "string" && typeof item.label === "string")
        .map((item) => ({ name: item.name as string, label: item.label as string }))
    : [];
  return { means, providers };
}

const recaptchaHeaders = (tokens?: RecaptchaTokens): Record<string, string> => {
  const headers: Record<string, string> = {};
  if (tokens?.recaptchaToken) headers["X-Recaptcha-Token"] = tokens.recaptchaToken;
  if (tokens?.recaptchaV2Token) headers["X-Recaptcha-V2-Token"] = tokens.recaptchaV2Token;
  return headers;
};

export async function sendSignupLink(input: SendSignupLinkInput, tokens?: RecaptchaTokens): Promise<SendSignupLinkResult> {
  try {
    const { data } = await axios.post<SendSignupLinkResult>("/api/auth/links/signup", input, { headers: recaptchaHeaders(tokens) });
    return data;
  } catch (error) {
    // 428(v2 チャレンジの要求)は呼び手が isV2ChallengeRequired で見分ける
    throw normalizeHttpError(error, "メールの送信に失敗しました", { rethrowStatuses: [428] });
  }
}

export async function continueSignupLink(token: string): Promise<ContinueSignupLinkResult> {
  try {
    const { data } = await axios.post<ContinueSignupLinkResult>("/api/auth/links/continue", { token });
    return data;
  } catch (error) {
    throw normalizeHttpError(error, "登録を続けられませんでした");
  }
}

export async function fetchSignupTicket(): Promise<SignupTicketView> {
  try {
    const { data } = await axios.get<SignupTicketView>("/api/auth/signup/ticket");
    return data;
  } catch (error) {
    throw normalizeHttpError(error, "登録の受付を読めませんでした");
  }
}

export async function submitSignup(payload: SignupSubmitPayload, tokens?: RecaptchaTokens): Promise<SignupSubmitResult> {
  try {
    const { data } = await axios.post<SignupSubmitResult>("/api/auth/signup/submit", payload, { headers: recaptchaHeaders(tokens) });
    return data;
  } catch (error) {
    throw normalizeHttpError(error, "本登録の処理に失敗しました", { rethrowStatuses: [428] });
  }
}
