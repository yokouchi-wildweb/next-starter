// src/lib/phoneVerificationBackend/fake.ts
// 記憶の中の実装 fake(テスト用。選択表には書けない)。送るだけの業者の形で、送ったコードは receivedCode で読む。
// 本物の業者の実装と同じ道具 ./codeSender.ts で作り、上流の実装 firebase(提供元が照合する形)と同じ契約 ./contract.ts を通る

import type { PhoneVerificationAdapter, PhoneVerificationClientAdapter } from "./adapter";
import { createCodeSenderAdapter, createCodeSenderClientAdapter } from "./codeSender";

const IMPLEMENTATION = "fake";

export type FakePhoneVerification = {
  server: PhoneVerificationAdapter;
  client: PhoneVerificationClientAdapter;
  /** その番号に最後に届いたコード。届いていなければ投げる */
  receivedCode(phoneNumber: string): string;
};

/** now = 今の時刻(ミリ秒。期限切れを試す時に渡す) */
export function createFakePhoneVerification({ now }: { now?: () => number } = {}): FakePhoneVerification {
  const inbox = new Map<string, string>();
  return {
    server: createCodeSenderAdapter({
      implementation: IMPLEMENTATION,
      isConfigured: () => ({ configured: true }),
      deliver: async ({ phoneNumber, code }) => void inbox.set(phoneNumber, code),
      now,
    }),
    client: createCodeSenderClientAdapter({ implementation: IMPLEMENTATION }),
    receivedCode(phoneNumber) {
      const code = inbox.get(phoneNumber);
      if (code === undefined) throw new Error("no code was sent to this number");
      return code;
    },
  };
}
