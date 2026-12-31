// src/lib/phoneVerificationBackend/firebaseClient/operations.ts
// 実装 firebase の画面の側の操作。確認ごとに別の Firebase のインスタンスで電話のログインをし、トークンを取ったら捨てる。
// 既定のインスタンスのログイン(アプリの利用者の Firebase のログイン)には触れず、番号をどのアカウントにも結ばない。
// SDK は操作を呼んだ時に loadSdk で初めて読む(項目を読んだだけでは読まない)

import type { PhoneVerificationChallenge, PhoneVerificationClientAdapter } from "../adapter";
import {
  PhoneVerificationFailedError,
  PhoneVerificationRateLimitedError,
  PhoneVerificationRejectedError,
  PhoneVerificationUnsupportedError,
} from "../errors";

const IMPLEMENTATION = "firebase";

/** 1 回の確認のための別のインスタンス。本物は ./sdk.ts、テストは偽物を渡す */
export type FirebasePhoneInstance = {
  /** 人の確認(reCAPTCHA)の部品を container の中に置く。onExpired = その有効期限切れ */
  createVerifier(container: string | HTMLElement, onExpired?: () => void): FirebasePhoneVerifier;
  /** コードを送る。confirm はこのインスタンスで電話のログインをし、トークンを読む口を返す */
  signInWithPhoneNumber(
    phoneNumber: string,
    verifier: FirebasePhoneVerifier,
  ): Promise<{ confirm(code: string): Promise<FirebasePhoneUser> }>;
  signOut(): Promise<void>;
  /** インスタンスを消す */
  dispose(): Promise<void>;
};

/** 電話でログインした利用者。トークンを読む口だけ */
export type FirebasePhoneUser = { getIdToken(): Promise<string> };

export type FirebasePhoneVerifier = { clear(): void };

/** SDK の口: 別のインスタンスを 1 つ作る(ログインは記憶の中だけに持つ) */
export type FirebasePhoneSdk = { open(): FirebasePhoneInstance };

/** コードの誤り(同じ続きで打ち直せる) */
const INVALID_CODES = new Set(["auth/invalid-verification-code", "auth/missing-verification-code"]);
/** 送り直しが要る */
const EXPIRED_CODES = new Set(["auth/code-expired", "auth/session-expired", "auth/invalid-verification-id"]);
const RATE_LIMITED_CODES = new Set(["auth/too-many-requests", "auth/quota-exceeded"]);
const INVALID_NUMBER_CODES = new Set(["auth/invalid-phone-number", "auth/missing-phone-number"]);
const HUMAN_CHECK_CODES = new Set([
  "auth/captcha-check-failed",
  "auth/invalid-app-credential",
  "auth/missing-app-credential",
  "auth/invalid-recaptcha-token",
  "auth/missing-recaptcha-token",
]);
const NETWORK_CODES = new Set(["auth/network-request-failed"]);

/** SDK・Firebase の誤りを口の誤りに写す(元の誤りは cause)。知らない誤り・設定が無い・SDK を読めないは unavailable */
function mapError(error: unknown): Error {
  // この操作が投げた口の誤り(待っている間の clear)
  if (error instanceof PhoneVerificationRejectedError) return error;
  const raw = (error as { code?: unknown } | null)?.code;
  const code = typeof raw === "string" ? raw : "";
  if (INVALID_CODES.has(code)) return new PhoneVerificationRejectedError("invalid", { cause: error });
  if (EXPIRED_CODES.has(code)) return new PhoneVerificationRejectedError("expired", { cause: error });
  if (RATE_LIMITED_CODES.has(code)) return new PhoneVerificationRateLimitedError(null, { cause: error });
  if (INVALID_NUMBER_CODES.has(code)) return new PhoneVerificationFailedError("invalidNumber", { cause: error });
  if (HUMAN_CHECK_CODES.has(code)) return new PhoneVerificationFailedError("humanCheckFailed", { cause: error });
  if (NETWORK_CODES.has(code)) return new PhoneVerificationFailedError("network", { cause: error });
  return new PhoneVerificationFailedError("unavailable", { cause: error });
}

/** 続きを残して同じ続きで試し直せる失敗か(コードの誤り・通信の失敗) */
function canRetry(error: Error): boolean {
  if (error instanceof PhoneVerificationRejectedError) return error.reason === "invalid";
  return error instanceof PhoneVerificationFailedError && error.reason === "network";
}

/** 片づけの 1 歩。失敗しても次の歩を続ける(片づけの失敗で確認の結果を変えない) */
async function quietly(step: () => void | Promise<void>): Promise<void> {
  try {
    await step();
  } catch {
    // 部品がもう無い等。インスタンスは記憶の中だけなので、残ってもページと一緒に消える
  }
}

export function createFirebasePhoneVerificationClient(loadSdk: () => Promise<FirebasePhoneSdk>): PhoneVerificationClientAdapter["bind"] {
  return (server) => ({
    async start({ phoneNumber, container, onChallengeExpired }): Promise<PhoneVerificationChallenge> {
      const started = await server.requestCode(phoneNumber);
      if (started.kind !== "client") throw new PhoneVerificationUnsupportedError(IMPLEMENTATION, `start(${started.kind})`);

      let instance: FirebasePhoneInstance | null = null;
      let verifier: FirebasePhoneVerifier | null = null;
      let closed = false;
      const close = async () => {
        if (closed) return;
        closed = true;
        await quietly(() => verifier?.clear());
        await quietly(() => instance?.signOut());
        await quietly(() => instance?.dispose());
      };

      try {
        instance = (await loadSdk()).open();
        verifier = instance.createVerifier(container, onChallengeExpired);
        const confirmation = await instance.signInWithPhoneNumber(phoneNumber, verifier);
        // 通ったコードとそのログイン。コードは 1 度しか通らないので、トークンだけ取れなかった時は同じコードならログインし直さない
        let signedIn: { code: string; user: FirebasePhoneUser } | null = null;
        return {
          async confirm(code) {
            if (closed) throw new PhoneVerificationRejectedError("expired");
            try {
              if (signedIn?.code !== code) signedIn = { code, user: await confirmation.confirm(code) };
              const token = await signedIn.user.getIdToken();
              // 待っている間に clear されたら、捨てた続きの証しは渡さない
              if (closed) throw new PhoneVerificationRejectedError("expired");
              await close();
              return { kind: "token", token };
            } catch (error) {
              const mapped = mapError(error);
              // 試し直せる失敗だけは残す(残りは clear で片づく)
              if (!canRetry(mapped)) await close();
              throw mapped;
            }
          },
          clear: () => void close(),
        };
      } catch (error) {
        await close();
        throw mapError(error);
      }
    },
  });
}
