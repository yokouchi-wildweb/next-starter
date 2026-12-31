// src/domains/core/phoneVerification/services/server/sendGuards.ts
// コードを送る前の守り: 宛先の国と、間隔・番号・利用者・IP の上限。値は ../../config.ts、数えるのは rateLimit
// 数える鍵に番号と IP をそのまま残さない。番号は桁が少なく、鍵の無い hash では総当たりで元が分かるので、サーバーの秘密を使う HMAC にする

import { createHmac } from "node:crypto";

import { consumeRateLimit, peekRateLimit, type ConsumeRateLimitInput, type RateLimitResult } from "@/domains/core/rateLimit/services/server";
import { DomainError } from "@/lib/errors";
import { getAuthJwtSecret } from "@/lib/jwt";

import { phoneVerificationConfig, type PhoneSendLimit } from "../../config";
import { PHONE_VERIFICATION_TEXTS, sendAgainText } from "../../constants/texts";

export type PhoneSendTarget = { userId: string; phoneNumber: string; ip: string | null };

/** 送ってよい国の番号か(400) */
export function assertAllowedCountry(phoneNumber: string): void {
  if (phoneVerificationConfig.allowedCallingCodes.some((code) => phoneNumber.startsWith(`+${code}`))) return;
  throw new DomainError(PHONE_VERIFICATION_TEXTS.countryNotAllowed, { status: 400 });
}

/** 用途の札つきの HMAC。札で、同じ秘密を使うほかの署名と値が重ならない */
function keyedHash(kind: "number" | "ip", value: string): string {
  return createHmac("sha256", getAuthJwtSecret()).update(`phoneVerification.sendLimit:${kind}:${value}`).digest("hex");
}

/** 国内の 0 を残した +810… を +81… と同じ番号として数える(0 が番号の一部の国もあるので、日本だけ) */
const sameNumber = (phoneNumber: string) => phoneNumber.replace(/^\+810/, "+81");

const fixed = ({ max, windowSeconds }: PhoneSendLimit) => ({ window: "fixed", windowSeconds, limit: max }) as const;

/** 数える順に並べた上限 */
function limitsOf({ userId, phoneNumber, ip }: PhoneSendTarget): ConsumeRateLimitInput[] {
  const { resendIntervalSeconds, limits } = phoneVerificationConfig;
  const number = keyedHash("number", sameNumber(phoneNumber));
  return [
    { key: { scope: "phoneVerification.interval", identifier: number }, rule: fixed({ max: 1, windowSeconds: resendIntervalSeconds }) },
    { key: { scope: "phoneVerification.number", identifier: number }, rule: fixed(limits.perNumber) },
    { key: { scope: "phoneVerification.user", identifier: userId }, rule: fixed(limits.perUser) },
    ...(ip ? [{ key: { scope: "phoneVerification.ip", identifier: keyedHash("ip", ip) }, rule: fixed(limits.perIp) }] : []),
  ];
}

/** 断り(429)。どの上限かは言わず、断った上限がすべて空く時までの待ち時間だけを言う */
function refusal(refused: RateLimitResult[]): DomainError {
  const sendableAt = new Date(Math.max(...refused.map(({ resetAt }) => resetAt.getTime())));
  return new DomainError(sendAgainText(sendableAt), { status: 429 });
}

/**
 * 送る 1 回を数える。先に全部の上限を読み、1 つでも断るなら何も数えない。
 * 読んだ後に同時の要求が先に数えた時は、数える途中で断る(その前に数えた分は残る)
 */
export async function countSend(target: PhoneSendTarget): Promise<void> {
  const limits = limitsOf(target);

  const refused = (await Promise.all(limits.map((limit) => peekRateLimit(limit)))).filter(({ allowed }) => !allowed);
  if (refused.length > 0) throw refusal(refused);

  for (const limit of limits) {
    const counted = await consumeRateLimit(limit);
    if (!counted.allowed) throw refusal([counted]);
  }
}
