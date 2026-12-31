// src/lib/sms/types.ts
// 1 つの番号へ 1 通送る送り手の形と、送った結果の型

export type SmsMessage = {
  /** 宛先。E.164 の形(+81…) */
  to: string;
  body: string;
  /** 業者が届けるのを諦めるまでの秒数。遅れて届いても意味の無い文に短く付ける */
  validForSeconds: number;
};

/** 断られた理由。invalidNumber = 宛先に送れない / rateLimited = 業者の上限 / unavailable = ほか(鍵・残高・国の許可・つながらない) */
export type SmsRefusedReason = "invalidNumber" | "rateLimited" | "unavailable";

/** 答えが分からない理由。timeout = 時間切れ / connectionLost = 途中の切断 / serverError = 業者の番号の無い 5xx */
export type SmsUnknownReason = "timeout" | "connectionLost" | "serverError";

/**
 * 送った結果。
 * - accepted: 業者が受け付けた(届いたかは分からない)。messageId は業者の答えから読めなければ null
 * - unknown: 送り始めた後、受け付けたか分からないまま終わった。届くことがあるので、送り直すかは呼び手が決める
 * - refused: はっきり断られたか、つながらなかった(届かない)。code = 業者の誤りの番号
 */
export type SmsOutcome =
  | { outcome: "accepted"; messageId: string | null }
  | { outcome: "unknown"; reason: SmsUnknownReason }
  | { outcome: "refused"; reason: SmsRefusedReason; code: number | null };

export type SmsSenderStatus = { configured: true } | { configured: false; missing: string[] };

export type SmsSender = {
  /** 鍵が揃っているか(名前だけを返す。通信しない・投げない) */
  isConfigured(): SmsSenderStatus;
  /** 1 通送る。自分では送り直さない。鍵が無ければ送る前に SmsNotConfiguredError を投げ、ほかは結果で返す */
  send(message: SmsMessage): Promise<SmsOutcome>;
};
