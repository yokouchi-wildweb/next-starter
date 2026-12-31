// src/lib/phoneVerificationBackend/smsDelivery.ts
// lib sms の送り手から deliver を作る: 文を作り、送った結果を口の約束(受け付けたら返る・断られたら投げる)に直す。
// 結果が分からない時は受け付けられた物として扱う: SMS は届くことが多く、断ると届いたコードが使えない。届かなければ間隔の後に送り直せる。
// ログには実装の名前・理由・業者の誤りの番号だけを書く

import type { SmsSender } from "@/lib/sms/server";

import type { DeliverPhoneCode } from "./codeCore";
import { phoneCodeText } from "./codeText";
import { PhoneVerificationFailedError, PhoneVerificationRateLimitedError } from "./errors";

export type SmsDeliveryOptions = {
  /** 実装の名前(ログに出す) */
  implementation: string;
  sender: SmsSender;
  /** 今の時刻(ミリ秒、テストが渡す) */
  now?: () => number;
};

export function createSmsDelivery({ implementation, sender, now = Date.now }: SmsDeliveryOptions): DeliverPhoneCode {
  return async ({ phoneNumber, code, expiresAt }) => {
    const result = await sender.send({
      to: phoneNumber,
      body: phoneCodeText(code),
      // 期限の切れたコードを遅れて届けない
      validForSeconds: Math.floor((expiresAt.getTime() - now()) / 1000),
    });
    if (result.outcome === "accepted") return;
    if (result.outcome === "unknown") {
      console.warn("[phoneVerificationBackend] result unknown", { implementation, reason: result.reason });
      return;
    }
    console.warn("[phoneVerificationBackend] refused by the provider", { implementation, reason: result.reason, code: result.code });
    if (result.reason === "rateLimited") throw new PhoneVerificationRateLimitedError(null);
    throw new PhoneVerificationFailedError(result.reason);
  };
}
