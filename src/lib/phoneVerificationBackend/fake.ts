// src/lib/phoneVerificationBackend/fake.ts
// 記憶の中の実装 fake(テスト用。選択表には書けない)。サーバーがコードを作って照合する形で、送ったコードは receivedCode で読む。
// 上流の実装 firebase(提供元が照合する形)と同じ契約 ./contract.ts を通る

import type { PhoneVerificationAdapter, PhoneVerificationClientAdapter } from "./adapter";
import { PhoneVerificationRejectedError, PhoneVerificationUnsupportedError } from "./errors";

const IMPLEMENTATION = "fake";
const CODE_TTL_MS = 5 * 60 * 1000;
const RESEND_INTERVAL_MS = 60 * 1000;

type Challenge = { userId: string; phoneNumber: string; code: string; expiresAt: number };

export type FakePhoneVerification = {
  server: PhoneVerificationAdapter;
  client: PhoneVerificationClientAdapter;
  /** その番号に最後に届いたコード。届いていなければ投げる */
  receivedCode(phoneNumber: string): string;
};

/** now = 今の時刻(ミリ秒。期限切れを試す時に渡す) */
export function createFakePhoneVerification({ now = Date.now }: { now?: () => number } = {}): FakePhoneVerification {
  const challenges = new Map<string, Challenge>();
  const inbox = new Map<string, string>();
  let next = 1;

  return {
    server: {
      isConfigured: () => ({ configured: true }),
      async start({ userId, phoneNumber }) {
        const sequence = next++;
        const challengeId = `fake-challenge-${sequence}`;
        const code = String(100000 + sequence);
        const expiresAt = now() + CODE_TTL_MS;
        challenges.set(challengeId, { userId, phoneNumber, code, expiresAt });
        inbox.set(phoneNumber, code);
        return {
          kind: "sent",
          challengeId,
          expiresAt: new Date(expiresAt).toISOString(),
          resendAt: new Date(now() + RESEND_INTERVAL_MS).toISOString(),
        };
      },
      async confirm({ userId, phoneNumber, proof }) {
        if (proof.kind !== "code") throw new PhoneVerificationUnsupportedError(IMPLEMENTATION, `confirm(${proof.kind})`);
        const challenge = challenges.get(proof.challengeId);
        if (!challenge) throw new PhoneVerificationRejectedError("invalid");
        if (challenge.userId !== userId || challenge.phoneNumber !== phoneNumber) throw new PhoneVerificationRejectedError("mismatch");
        if (challenge.expiresAt <= now()) throw new PhoneVerificationRejectedError("expired");
        if (challenge.code !== proof.code) throw new PhoneVerificationRejectedError("invalid");
        challenges.delete(proof.challengeId);
        // 提供元にアカウントを作らないので片づける物は無い
        return { phoneNumber, discard: async () => {} };
      },
    },
    client: {
      isConfigured: () => ({ configured: true }),
      bind: (server) => ({
        async start({ phoneNumber }) {
          const started = await server.requestCode(phoneNumber);
          if (started.kind !== "sent") throw new PhoneVerificationUnsupportedError(IMPLEMENTATION, `start(${started.kind})`);
          let cleared = false;
          return {
            // 照合はサーバーがするので、ここではコードの正しさは分からない
            async confirm(code) {
              if (cleared) throw new PhoneVerificationRejectedError("expired");
              return { kind: "code", challengeId: started.challengeId, code };
            },
            clear() {
              cleared = true;
            },
          };
        },
      }),
    },
    receivedCode(phoneNumber) {
      const code = inbox.get(phoneNumber);
      if (code === undefined) throw new Error("no code was sent to this number");
      return code;
    },
  };
}
