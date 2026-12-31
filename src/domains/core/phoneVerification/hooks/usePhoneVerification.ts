// src/domains/core/phoneVerification/hooks/usePhoneVerification.ts

"use client";

import { isDevelopment } from "@/lib/appEnv";
import { useState, useCallback, useRef } from "react";
import type { AuthClientSession, PhoneLinkChallenge } from "@/lib/authBackend/client";
import { getFirebasePhoneAuthErrorMessage } from "@/lib/firebase";
import { getAuthClientOperations, providerErrorCode } from "@/domains/core/auth/services/client/authClientPort";
import {
  checkPhoneAvailability,
  verifyPhone,
} from "../services/client/phoneVerification";
import { formatToE164 } from "@/domains/core/user/utils/phoneNumber";
import { PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID } from "../constants";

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

const RECAPTCHA_CONTAINER_ID = PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID;

// 認証の口のログインの準備完了のタイムアウト（ミリ秒）
const AUTH_READY_TIMEOUT = 5000;

// デバッグ用ログ関数（開発環境のみ出力）
// uid / email / 電話番号 / verificationId などの個人情報・認証情報は渡さないこと
const DEBUG = isDevelopment();
const debugLog = (message: string, data?: unknown) => {
  if (DEBUG) {
    console.log(`[PhoneVerification] ${message}`, data ?? "");
  }
};

/** 画面に出す文言: 提供元の誤りの名前(口の誤りは cause に持つ)で電話認証の文言の表を引く */
const phoneAuthErrorMessage = (error: unknown, fallbackMessage: string) =>
  getFirebasePhoneAuthErrorMessage({ code: providerErrorCode(error) ?? undefined }, fallbackMessage);

/**
 * 認証の口のログインが準備完了するまで待機し、現在のセッションを返す
 * サインアップ直後など、useFirebaseAuthSyncの同期完了前に呼び出された場合に対応
 * (observeSession は今の状態ですぐ 1 回呼ばれる。ログイン済みならそこで返る)
 */
const waitForSession = (): Promise<AuthClientSession> => {
  return new Promise((resolve, reject) => {
    debugLog("Waiting for auth session to be ready...");
    let settled = false;
    let unsubscribe: (() => void) | null = null;
    const finish = () => {
      settled = true;
      clearTimeout(timeoutId);
      unsubscribe?.();
    };

    const timeoutId = setTimeout(() => {
      if (settled) return;
      finish();
      reject(new Error("認証の準備がタイムアウトしました。ページを再読み込みしてください。"));
    }, AUTH_READY_TIMEOUT);

    try {
      unsubscribe = getAuthClientOperations().observeSession(
        (session) => {
          if (session && !settled) {
            finish();
            debugLog("Auth session is ready");
            resolve(session);
          }
        },
        {
          // 聞き始められなかった(提供元の SDK を読めない等): タイムアウトを待たずに失敗にする
          onError: (error) => {
            if (settled) return;
            finish();
            reject(error);
          },
        },
      );
      // すぐ呼ばれて済んでいたら、ここで聞くのをやめる
      if (settled) unsubscribe();
    } catch (error) {
      finish();
      reject(error);
    }
  });
};

/** ログイン中か(認証の口のトークンが得られるか)。得られなければ「ログインが必要です」 */
const assertSignedIn = async () => {
  const idToken = await getAuthClientOperations().getIdToken();
  if (idToken === null) {
    throw new Error("ログインが必要です");
  }
};

/**
 * 電話番号認証フローを管理するフック（ハイブリッド方式）
 *
 * このフックは以下の2つの処理を行います：
 * 1. 認証の口(提供元)の側: 既存ユーザーに電話番号をリンク（Firebase では電話番号プロバイダ、MFA対応可能）
 * 2. 自前DB側: phoneNumber, phoneVerifiedAtを保存（ビジネスロジック用）
 *
 * 前提条件:
 * - ユーザーが認証の口(提供元)でログイン済みであること
 * - 電話番号が他のユーザーに使用されていないこと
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

  // 確認のコードを送った後の続き(confirm でコードを照らして結ぶ。clear で人の確認(reCAPTCHA)の部品を片づける)
  const challengeRef = useRef<PhoneLinkChallenge | null>(null);

  // 今の続きを片づける(人の確認の部品も)
  const clearChallenge = useCallback(() => {
    const challenge = challengeRef.current;
    if (challenge) {
      debugLog("Clearing phone link challenge");
      challenge.clear();
      challengeRef.current = null;
    }
  }, []);

  // 確認のコードを送る(登録 = add、変更 = replace。人の確認は RECAPTCHA_CONTAINER_ID の要素に置く)
  const startChallenge = useCallback(
    async (e164PhoneNumber: string) => {
      const container = document.getElementById(RECAPTCHA_CONTAINER_ID);
      debugLog("reCAPTCHA container element", {
        containerId: RECAPTCHA_CONTAINER_ID,
        exists: !!container,
      });
      debugLog(`Calling linkPhoneNumber (${mode} mode)...`);
      challengeRef.current = await getAuthClientOperations().linkPhoneNumber({
        phoneNumber: e164PhoneNumber,
        mode: mode === "change" ? "replace" : "add",
        challengeContainer: RECAPTCHA_CONTAINER_ID,
        onChallengeExpired: () => {
          debugLog("reCAPTCHA callback: EXPIRED");
          setError(new Error("reCAPTCHAの有効期限が切れました。再度お試しください。"));
        },
      });
      debugLog("linkPhoneNumber SUCCESS");
    },
    [mode],
  );

  // OTP送信
  const sendOtp = useCallback(async () => {
    debugLog("sendOtp called", { mode, hasPhoneNumber: phoneNumber.length > 0 });
    setIsLoading(true);
    setError(null);

    try {
      // 認証の口のログインが準備完了するまで待機してセッションを取得
      // サインアップ直後など、useFirebaseAuthSyncの同期完了前でも対応可能
      let session: AuthClientSession;
      try {
        session = await waitForSession();
      } catch (authError) {
        debugLog("waitForSession failed", {
          errorMessage: authError instanceof Error ? authError.message : String(authError),
        });
        throw authError;
      }

      debugLog("session check", {
        exists: !!session,
        hasEmail: !!session.email,
        hasPhoneNumber: !!session.phoneNumber,
      });

      const e164PhoneNumber = formatToE164(phoneNumber);
      debugLog("E.164 formatted phone number", { digits: e164PhoneNumber.length - 1 });

      // 電話番号の重複チェック
      debugLog("Checking phone availability...");
      const { available } = await checkPhoneAvailability({
        phoneNumber: e164PhoneNumber,
      });
      debugLog("Phone availability result", { available });

      if (!available) {
        throw new Error("この電話番号は既に使用されています");
      }

      // ユーザー情報を最新化してからIDトークンをリフレッシュ
      debugLog("Reloading user and refreshing ID token...");
      try {
        // サインアップ直後など、提供元の状態が完全に同期されていない場合に対応
        await getAuthClientOperations().getIdToken({ refresh: true });
        debugLog("ID token refreshed successfully");
      } catch (tokenError) {
        debugLog("User reload or ID token refresh failed", {
          errorMessage: tokenError instanceof Error ? tokenError.message : String(tokenError),
          errorCode: (tokenError as { code?: string })?.code,
        });
        throw new Error("認証セッションが無効です。再ログインしてください。");
      }

      // 確認のコードを送る(変更モードは OTP 検証で今の番号を外して付け替える)
      clearChallenge();
      await startChallenge(e164PhoneNumber);

      setPhoneNumber(e164PhoneNumber);
      setStep("otp");
    } catch (err) {
      debugLog("sendOtp ERROR", {
        errorName: err instanceof Error ? err.name : "Unknown",
        errorMessage: err instanceof Error ? err.message : String(err),
        errorCode: (err as { code?: string })?.code,
      });

      // エラーメッセージを日本語に変換
      const errMessage = err instanceof Error ? err.message : String(err);
      let errorMessage: string;

      if (errMessage.includes("reCAPTCHA has already been rendered")) {
        errorMessage = "ページを再読み込みして、もう一度お試しください。";
      } else if (errMessage === "この電話番号は既に使用されています") {
        // 自前のバリデーションエラーはそのまま
        errorMessage = errMessage;
      } else {
        errorMessage = phoneAuthErrorMessage(err, "SMS送信に失敗しました。しばらく経ってからお試しください。");
      }

      const error = new Error(errorMessage);
      setError(error);

      // 人の確認の部品をリセット
      clearChallenge();

      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [phoneNumber, mode, clearChallenge, startChallenge]);

  // OTP検証
  const verifyOtp = useCallback(async (otpCode: string) => {
    debugLog("verifyOtp called", { mode, hasChallenge: !!challengeRef.current });

    setIsLoading(true);
    setError(null);

    try {
      await assertSignedIn();

      const challenge = challengeRef.current;
      if (!challenge) {
        throw new Error("先にSMSを送信してください");
      }

      // コードを照らして電話番号をリンク(変更モードは今の番号を外してから付け替える)し、IDトークンを受け取る
      debugLog(`Confirming OTP (${mode} mode)...`);
      const { idToken } = await challenge.confirm(otpCode);
      debugLog("confirm SUCCESS");
      if (idToken === null) {
        throw new Error("認証セッションが無効です。再ログインしてください。");
      }

      // サーバーに検証完了を通知してDBを更新
      const result = await verifyPhone({
        phoneNumber,
        idToken,
      });

      setPhoneVerifiedAt(new Date(result.phoneVerifiedAt));
      setStep("complete");
    } catch (err) {
      debugLog("verifyOtp ERROR", {
        errorName: err instanceof Error ? err.name : "Unknown",
        errorMessage: err instanceof Error ? err.message : String(err),
        errorCode: (err as { code?: string })?.code,
      });

      const errorMessage = phoneAuthErrorMessage(err, "認証コードの検証に失敗しました。");
      const error = new Error(errorMessage);
      setError(error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [phoneNumber, mode]);

  // OTP再送信
  const resendOtp = useCallback(async () => {
    debugLog("resendOtp called", { mode });

    // 前の続き(人の確認の部品も)を片づけて送り直す
    clearChallenge();

    setIsLoading(true);
    setError(null);

    try {
      // ログイン中かを確かめる
      await assertSignedIn();

      // 同じ番号でもう一度確認のコードを送る(再送 = 送る操作をもう一度)
      debugLog(`Resending (${mode} mode)...`);
      await startChallenge(phoneNumber);
    } catch (err) {
      debugLog("resendOtp ERROR", {
        errorMessage: err instanceof Error ? err.message : String(err),
        errorCode: (err as { code?: string })?.code,
      });

      const errorMessage = phoneAuthErrorMessage(err, "SMS再送信に失敗しました。しばらく経ってからお試しください。");
      const error = new Error(errorMessage);
      setError(error);

      // 人の確認の部品をリセット
      clearChallenge();

      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [phoneNumber, mode, clearChallenge, startChallenge]);

  // リセット
  const reset = useCallback(() => {
    setStep("input");
    setPhoneNumber("");
    setIsLoading(false);
    setError(null);
    setPhoneVerifiedAt(null);
    clearChallenge();
  }, [clearChallenge]);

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
    recaptchaContainerId: RECAPTCHA_CONTAINER_ID,
    mode,
    currentPhoneNumber: currentPhoneNumberProp,
  };
}
