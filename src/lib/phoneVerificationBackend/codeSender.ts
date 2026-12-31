// src/lib/phoneVerificationBackend/codeSender.ts
// 送るだけの業者から実装を作る道具(サーバーの側と画面の側に 1 つずつ)。コードを作る・照らすのは ./codeCore.ts

import type { BackendAdapter } from "@/lib/backends";

import type { PhoneVerificationAdapter, PhoneVerificationClientAdapter } from "./adapter";
import { confirmPhoneCode, startPhoneCode, type DeliverPhoneCode } from "./codeCore";
import { PhoneVerificationRejectedError, PhoneVerificationUnsupportedError } from "./errors";

export type CodeSenderOptions = {
  /** 実装の名前(選択表の名前。誤りとログに出す) */
  implementation: string;
  /** 送る設定が揃っているか */
  isConfigured: BackendAdapter["isConfigured"];
  deliver: DeliverPhoneCode;
  /** 今の時刻(ミリ秒、テストが渡す) */
  now?: () => number;
};

/** サーバーの側の実装を作る */
export function createCodeSenderAdapter({ implementation, isConfigured, deliver, now = Date.now }: CodeSenderOptions): PhoneVerificationAdapter {
  return {
    isConfigured,
    bind(store) {
      const core = { implementation, deliver, store, now };
      return {
        start: (input) => startPhoneCode(core, input),
        confirm: (input) => confirmPhoneCode(core, input),
      };
    },
  };
}

/** 画面の側の実装を作る。送るのも照らすのもサーバーなので、設定も提供元の部品も無い */
export function createCodeSenderClientAdapter({ implementation }: Pick<CodeSenderOptions, "implementation">): PhoneVerificationClientAdapter {
  return {
    isConfigured: () => ({ configured: true }),
    bind: (server) => ({
      async start({ phoneNumber }) {
        const started = await server.requestCode(phoneNumber);
        if (started.kind !== "sent") throw new PhoneVerificationUnsupportedError(implementation, `start(${started.kind})`);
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
  };
}
