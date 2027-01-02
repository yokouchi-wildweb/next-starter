// src/lib/mail/fake.ts
// 記憶の中の実装 fake(テスト用。選択表には書けない)。送らずに引数を残す。本物の実装と同じ契約 ./contract.ts を通る

import type { MailAdapter, ProviderSendParams } from "./adapter";
import { MailSendError, type MailSendErrorKind } from "./errors";

export type FakeMail = {
  /** send() の先に入れる実装(setMailAdapterOverride に渡す) */
  adapter: MailAdapter;
  /** 送った物(send() が実装へ渡した引数。古い順) */
  sent: ProviderSendParams[];
  /** 次の 1 回の送信だけを、この分類の失敗にする(送った物には残らない) */
  failNext(kind: MailSendErrorKind): void;
  /** 送った物と、決めた失敗を消す */
  reset(): void;
};

export function createFakeMail(): FakeMail {
  const sent: ProviderSendParams[] = [];
  let next: MailSendErrorKind | null = null;
  let count = 0;
  return {
    sent,
    adapter: {
      isConfigured: () => ({ configured: true }),
      async send(params) {
        const kind = next;
        next = null;
        if (kind) {
          throw new MailSendError({ message: `メール送信に失敗しました（fake）: ${kind}`, kind, provider: "fake", status: null });
        }
        sent.push(params);
        count += 1;
        return { provider: "fake", providerMessageId: `fake-${count}` };
      },
    },
    failNext(kind) {
      next = kind;
    },
    reset() {
      sent.length = 0;
      next = null;
    },
  };
}
