// src/lib/phoneVerificationBackend/firebaseClient/operations.ts
// 実装 firebase の画面の側の操作。確認ごとに別の Firebase のインスタンスで電話のログインをし、トークンを取ったら捨てる。
// 既定のインスタンスのログイン(アプリの利用者の Firebase のログイン)には触れず、番号をどのアカウントにも結ばない。
// SDK は操作を呼んだ時に loadSdk で初めて読む(項目を読んだだけでは読まない)

import type { PhoneVerificationChallenge, PhoneVerificationClientAdapter } from "../adapter";
import { PhoneVerificationRateLimitedError, PhoneVerificationRejectedError, PhoneVerificationUnsupportedError } from "../errors";

const IMPLEMENTATION = "firebase";

/** 1 回の確認のための別のインスタンス。本物は ./sdk.ts、テストは偽物を渡す */
export type FirebasePhoneInstance = {
  /** 人の確認(reCAPTCHA)の部品を container の中に置く。onExpired = その有効期限切れ */
  createVerifier(container: string | HTMLElement, onExpired?: () => void): FirebasePhoneVerifier;
  /** コードを送る。confirm はこのインスタンスで電話のログインをし、トークンを読む口を返す */
  signInWithPhoneNumber(
    phoneNumber: string,
    verifier: FirebasePhoneVerifier,
  ): Promise<{ confirm(code: string): Promise<{ getIdToken(): Promise<string> }> }>;
  signOut(): Promise<void>;
  /** インスタンスを消す */
  dispose(): Promise<void>;
};

export type FirebasePhoneVerifier = { clear(): void };

/** SDK の口: 別のインスタンスを 1 つ作る(ログインは記憶の中だけに持つ) */
export type FirebasePhoneSdk = { open(): FirebasePhoneInstance };

/** コードの誤り(同じ続きで打ち直せる) */
const INVALID_CODES = new Set(["auth/invalid-verification-code", "auth/missing-verification-code"]);
/** 送り直しが要る */
const EXPIRED_CODES = new Set(["auth/code-expired", "auth/session-expired", "auth/invalid-verification-id"]);
const RATE_LIMITED_CODES = new Set(["auth/too-many-requests", "auth/quota-exceeded"]);

/** Firebase の誤りの名前を口の誤りに写す(元の誤りは cause)。知らない名前・通信の障害はそのまま */
function mapError(error: unknown): unknown {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code !== "string") return error;
  if (INVALID_CODES.has(code)) return new PhoneVerificationRejectedError("invalid", { cause: error });
  if (EXPIRED_CODES.has(code)) return new PhoneVerificationRejectedError("expired", { cause: error });
  if (RATE_LIMITED_CODES.has(code)) return new PhoneVerificationRateLimitedError(null, { cause: error });
  return error;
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

      const instance = (await loadSdk()).open();
      let verifier: FirebasePhoneVerifier | null = null;
      let closed = false;
      const close = async () => {
        if (closed) return;
        closed = true;
        await quietly(() => verifier?.clear());
        await quietly(() => instance.signOut());
        await quietly(() => instance.dispose());
      };

      try {
        verifier = instance.createVerifier(container, onChallengeExpired);
        const confirmation = await instance.signInWithPhoneNumber(phoneNumber, verifier);
        return {
          async confirm(code) {
            if (closed) throw new PhoneVerificationRejectedError("expired");
            try {
              const user = await confirmation.confirm(code);
              const token = await user.getIdToken();
              // 待っている間に clear されたら、捨てた続きの証しは渡さない
              if (closed) throw new PhoneVerificationRejectedError("expired");
              await close();
              return { kind: "token", token };
            } catch (error) {
              const mapped = mapError(error);
              // コードの誤りだけは打ち直せるように残す(残りは clear で片づく)
              if (!(mapped instanceof PhoneVerificationRejectedError && mapped.reason === "invalid")) await close();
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
