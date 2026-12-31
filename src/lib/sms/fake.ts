// src/lib/sms/fake.ts
// 記憶の中の送り手(テスト用)。送った文は sent で読み、次からの答えは answerWith で決める

import type { SmsMessage, SmsOutcome, SmsSender } from "./types";

export type FakeSmsSender = SmsSender & {
  sent: SmsMessage[];
  answerWith(outcome: SmsOutcome): void;
};

export function createFakeSmsSender(): FakeSmsSender {
  const sent: SmsMessage[] = [];
  let answer: SmsOutcome = { outcome: "accepted", messageId: "fake" };
  return {
    sent,
    answerWith(outcome) {
      answer = outcome;
    },
    isConfigured: () => ({ configured: true }),
    async send(message) {
      sent.push(message);
      return answer;
    },
  };
}
