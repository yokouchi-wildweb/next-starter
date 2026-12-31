// src/domains/core/phoneVerification/services/server/sendGuards.ts
// コードを送る前の守り: 宛先の国と、間隔・番号・利用者・IP の上限。値は ../../config.ts、数えるのは rateLimit
// 数える鍵に番号と IP をそのまま残さない。番号は桁が少なく、鍵の無い hash では総当たりで元が分かるので、サーバーの秘密を使う HMAC にする

import { consumeRateLimit, peekRateLimit, type ConsumeRateLimitInput, type RateLimitResult } from "@/domains/core/rateLimit/services/server";
import { DomainError } from "@/lib/errors";

import { phoneVerificationConfig, type PhoneSendLimit } from "../../config";
import { PHONE_VERIFICATION_TEXTS, sendAgainText } from "../../constants/texts";
import { keyedHash } from "./keyedHash";

export type PhoneSendTarget = { userId: string; phoneNumber: string; ip: string | null };

/** 送ってよい国の番号か(400) */
export function assertAllowedCountry(phoneNumber: string): void {
  if (phoneVerificationConfig.allowedCallingCodes.some((code) => phoneNumber.startsWith(`+${code}`))) return;
  throw new DomainError(PHONE_VERIFICATION_TEXTS.countryNotAllowed, { status: 400 });
}

const limitKey = (kind: "number" | "ip", value: string) => keyedHash("sendLimit", `${kind}:${value}`);

/** 国内の 0 を残した +810… を +81… と同じ番号として数える(0 が番号の一部の国もあるので、日本だけ) */
const sameNumber = (phoneNumber: string) => phoneNumber.replace(/^\+810/, "+81");

const fixed = ({ max, windowSeconds }: PhoneSendLimit) => ({ window: "fixed", windowSeconds, limit: max }) as const;

/** 数える順に並べた上限。先頭は送る間隔 */
function limitsOf({ userId, phoneNumber, ip }: PhoneSendTarget): ConsumeRateLimitInput[] {
  const { resendIntervalSeconds, limits } = phoneVerificationConfig;
  const number = limitKey("number", sameNumber(phoneNumber));
  return [
    { key: { scope: "phoneVerification.interval", identifier: number }, rule: fixed({ max: 1, windowSeconds: resendIntervalSeconds }) },
    { key: { scope: "phoneVerification.number", identifier: number }, rule: fixed(limits.perNumber) },
    { key: { scope: "phoneVerification.user", identifier: userId }, rule: fixed(limits.perUser) },
    ...(ip ? [{ key: { scope: "phoneVerification.ip", identifier: limitKey("ip", ip) }, rule: fixed(limits.perIp) }] : []),
  ];
}

/** 断り(429)。どの上限かは言わず、断った上限がすべて空く時までの待ち時間だけを言う */
function refusal(refused: RateLimitResult[]): DomainError {
  const sendableAt = new Date(Math.max(...refused.map(({ resetAt }) => resetAt.getTime())));
  return new DomainError(sendAgainText(sendableAt), { status: 429 });
}

/**
 * 送る 1 回を数え、同じ番号へもう一度送れるようになる時刻(送る間隔が空く時)を返す。先に全部の上限を読み、1 つでも断るなら何も数えない。
 * 読んだ後に同時の要求が先に数えた時は、数える途中で断る(その前に数えた分は残る)
 */
export async function countSend(target: PhoneSendTarget): Promise<{ resendAt: Date }> {
  const limits = limitsOf(target);

  const refused = (await Promise.all(limits.map((limit) => peekRateLimit(limit)))).filter(({ allowed }) => !allowed);
  if (refused.length > 0) throw refusal(refused);

  const resets: Date[] = [];
  for (const limit of limits) {
    const counted = await consumeRateLimit(limit);
    if (!counted.allowed) throw refusal([counted]);
    resets.push(counted.resetAt);
  }
  const [resendAt] = resets;
  return { resendAt };
}
