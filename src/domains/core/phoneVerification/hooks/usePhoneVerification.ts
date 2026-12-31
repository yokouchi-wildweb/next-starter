// src/domains/core/phoneVerification/hooks/usePhoneVerification.ts

"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { formatToE164 } from "@/domains/core/user/utils/phoneNumber";
import { isDevelopment } from "@/lib/appEnv";
import { getPhoneVerificationClientAdapter, type PhoneVerificationChallenge } from "@/lib/phoneVerificationBackend/client";

import { PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID } from "../constants";
import { PHONE_VERIFICATION_TEXTS } from "../constants/texts";
import { startPhoneVerification, verifyPhone } from "../services/client/phoneVerification";
import { phoneVerificationMessage } from "../utils/phoneVerificationMessage";

export type PhoneVerificationStep = "input" | "otp" | "complete";

export type PhoneVerificationMode = "register" | "change";

export type PhoneVerificationState = {
  step: PhoneVerificationStep;
  phoneNumber: string;
  isLoading: boolean;
  error: Error | null;
  phoneVerifiedAt: Date | null;
};

export type UsePhoneVerificationOptions = {
  /** 認証モード: "register" = 新規登録, "change" = 番号変更 */
  mode?: PhoneVerificationMode;
  /** 変更モード時の現在の電話番号 */
  currentPhoneNumber?: string | null;
};

export type UsePhoneVerificationReturn = PhoneVerificationState & {
  setPhoneNumber: (phoneNumber: string) => void;
  sendOtp: () => Promise<void>;
  verifyOtp: (otpCode: string) => Promise<void>;
  resendOtp: () => Promise<void>;
  reset: () => void;
  recaptchaContainerId: string;
  /** 現在のモード */
  mode: PhoneVerificationMode;
  /** 変更モード時の現在の電話番号 */
  currentPhoneNumber: string | null;
};

const SEND_FAILED = "SMS送信に失敗しました。しばらく経ってからお試しください。";
const RESEND_FAILED = "SMS再送信に失敗しました。しばらく経ってからお試しください。";
const VERIFY_FAILED = "認証コードの検証に失敗しました。";

// デバッグ用ログ関数（開発環境のみ出力）。電話番号・コード・トークンなどの個人情報・認証情報は渡さないこと
const DEBUG = isDevelopment();
const debugLog = (message: string, data?: unknown) => {
  if (DEBUG) {
    console.log(`[PhoneVerification] ${message}`, data ?? "");
  }
};

/** 失敗を、画面に出す文を持つ Error にする */
const toDisplayError = (operation: string, error: unknown, fallback: string): Error => {
  debugLog(`${operation} failed`, {
    name: error instanceof Error ? error.name : "unknown",
    reason: (error as { reason?: unknown } | null)?.reason,
    status: (error as { status?: unknown } | null)?.status,
  });
  return new Error(phoneVerificationMessage(error, fallback), { cause: error });
};

/**
 * 電話番号認証フローを管理するフック
 *
 * 画面の側の口 phoneVerificationClient(@/lib/phoneVerificationBackend/client)でコードを送って証しを得て、
 * 自分の API(/api/phone-verification)が証しを照らしてログイン中の利用者に番号を保存する。
 * 番号はログインのアカウントに結ばない。ログインしているかは API が確かめる(401)
 *
 * 使用例:
 * ```tsx
 * const { step, phoneNumber, setPhoneNumber, sendOtp, verifyOtp } = usePhoneVerification();
 *
 * // Step 1: 電話番号入力
 * <input value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
 * <button onClick={sendOtp}>送信</button>
 *
 * // Step 2: OTP入力
 * <input value={otpCode} onChange={(e) => setOtpCode(e.target.value)} />
 * <button onClick={() => verifyOtp(otpCode)}>検証</button>
 * ```
 */
export function usePhoneVerification(
  options: UsePhoneVerificationOptions = {}
): UsePhoneVerificationReturn {
  const { mode = "register", currentPhoneNumber: currentPhoneNumberProp = null } = options;

  const [step, setStep] = useState<PhoneVerificationStep>("input");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [phoneVerifiedAt, setPhoneVerifiedAt] = useState<Date | null>(null);

  // コードを送った後の続き(confirm でコードから証しを得る)
  const challengeRef = useRef<PhoneVerificationChallenge | null>(null);
  // 今の試みの番号。サーバーが送り直しを受けた時・確認できた時・リセット・画面を離れる時に進み、前の試みの結果は捨てる
  const attemptRef = useRef(0);

  // 今の試みを終える: 続きを片づけ、待っている途中の結果を受け取らない。次の試みの番号を返す
  const endAttempt = useCallback((): number => {
    challengeRef.current?.clear();
    challengeRef.current = null;
    attemptRef.current += 1;
    return attemptRef.current;
  }, []);

  // 画面を離れる時に必ず片づける(コードの誤りの後は続きが残っている)
  useEffect(() => {
    return () => {
      endAttempt();
    };
  }, [endAttempt]);

  // コードを送る(初めても送り直しも同じ)。宛先の国・番号の重なり・回数の上限は、口が送る前に呼ぶ requestCode のサーバーが見る。
  // サーバーが断ったら何も送られていないので、前の試みはそのまま続く(届いているコードを打てる)。受けたら、口が次の部品を置く前に前の続きを片づける
  const send = useCallback(
    async (e164PhoneNumber: string, operation: string, fallback: string) => {
      let attempt = attemptRef.current;
      const isCurrent = () => attemptRef.current === attempt;
      setIsLoading(true);
      setError(null);

      try {
        const operations = getPhoneVerificationClientAdapter().bind({
          requestCode: async (target) => {
            const started = await startPhoneVerification({ phoneNumber: target });
            if (isCurrent()) attempt = endAttempt();
            return started;
          },
        });
        const challenge = await operations.start({
          phoneNumber: e164PhoneNumber,
          container: PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID,
          onChallengeExpired: () => {
            if (isCurrent()) setError(new Error(PHONE_VERIFICATION_TEXTS.humanCheckExpired));
          },
        });
        // 送っている間に画面を離れた・リセットした
        if (!isCurrent()) {
          challenge.clear();
          return;
        }
        challengeRef.current = challenge;
        setPhoneNumber(e164PhoneNumber);
        setStep("otp");
      } catch (cause) {
        if (!isCurrent()) return;
        const displayError = toDisplayError(operation, cause, fallback);
        setError(displayError);
        throw displayError;
      } finally {
        if (isCurrent()) setIsLoading(false);
      }
    },
    [endAttempt],
  );

  // OTP送信
  const sendOtp = useCallback(() => send(formatToE164(phoneNumber), "sendOtp", SEND_FAILED), [send, phoneNumber]);

  // OTP再送信(同じ番号へもう一度送る)
  const resendOtp = useCallback(() => send(phoneNumber, "resendOtp", RESEND_FAILED), [send, phoneNumber]);

  // OTP検証
  const verifyOtp = useCallback(
    async (otpCode: string) => {
      const attempt = attemptRef.current;
      const isCurrent = () => attemptRef.current === attempt;
      setIsLoading(true);
      setError(null);

      try {
        const challenge = challengeRef.current;
        if (!challenge) throw new Error("no challenge: send the code first");

        // コードの誤りは、画面の側の口でもサーバーでも分かりうる。どちらも続きは残り、打ち直せる
        const proof = await challenge.confirm(otpCode);
        const result = await verifyPhone({ phoneNumber, proof });
        if (!isCurrent()) return;

        // 待っている途中の送り直しがあれば、その結果も捨てる
        endAttempt();
        setPhoneVerifiedAt(new Date(result.phoneVerifiedAt));
        setStep("complete");
        setIsLoading(false);
      } catch (cause) {
        if (!isCurrent()) return;
        const displayError = toDisplayError("verifyOtp", cause, VERIFY_FAILED);
        setError(displayError);
        throw displayError;
      } finally {
        if (isCurrent()) setIsLoading(false);
      }
    },
    [endAttempt, phoneNumber],
  );

  // リセット
  const reset = useCallback(() => {
    endAttempt();
    setStep("input");
    setPhoneNumber("");
    setIsLoading(false);
    setError(null);
    setPhoneVerifiedAt(null);
  }, [endAttempt]);

  return {
    step,
    phoneNumber,
    isLoading,
    error,
    phoneVerifiedAt,
    setPhoneNumber,
    sendOtp,
    verifyOtp,
    resendOtp,
    reset,
    recaptchaContainerId: PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID,
    mode,
    currentPhoneNumber: currentPhoneNumberProp,
  };
}
