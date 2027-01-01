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

const fixed = ({ max, windowSeconds }: PhoneSendLimit) => ({ window: "fixed", windowSeconds, limit: max }) as const;

/** 送る人の上限(利用者・IP) */
function senderLimitsOf({ userId, ip }: PhoneSendTarget): ConsumeRateLimitInput[] {
  const { limits } = phoneVerificationConfig;
  return [
    { key: { scope: "phoneVerification.user", identifier: userId }, rule: fixed(limits.perUser) },
    ...(ip ? [{ key: { scope: "phoneVerification.ip", identifier: limitKey("ip", ip) }, rule: fixed(limits.perIp) }] : []),
  ];
}

/** 数える順に並べた上限の全部。先頭は送る間隔。番号は受け口のスキーマが 1 つの形にそろえてある(+810… と +81… は同じ鍵) */
function limitsOf(target: PhoneSendTarget): ConsumeRateLimitInput[] {
  const { resendIntervalSeconds, limits } = phoneVerificationConfig;
  const number = limitKey("number", target.phoneNumber);
  return [
    { key: { scope: "phoneVerification.interval", identifier: number }, rule: fixed({ max: 1, windowSeconds: resendIntervalSeconds }) },
    { key: { scope: "phoneVerification.number", identifier: number }, rule: fixed(limits.perNumber) },
    ...senderLimitsOf(target),
  ];
}

/** 断り(429)。どの上限かは言わず、断った上限がすべて空く時までの待ち時間だけを言う */
function refusal(refused: RateLimitResult[]): DomainError {
  const sendableAt = new Date(Math.max(...refused.map(({ resetAt }) => resetAt.getTime())));
  return new DomainError(sendAgainText(sendableAt), { status: 429 });
}

/** 全部の上限を読み、1 つでも届いていれば断る(429)。数えない */
export async function assertWithinLimits(target: PhoneSendTarget): Promise<void> {
  const refused = (await Promise.all(limitsOf(target).map((limit) => peekRateLimit(limit)))).filter(({ allowed }) => !allowed);
  if (refused.length > 0) throw refusal(refused);
}

/** 順に 1 回ずつ数える。読んだ後に同時の要求が先に数えた時は、途中で断る(その前に数えた分は残る) */
async function consumeAll(limits: ConsumeRateLimitInput[]): Promise<Date[]> {
  const resets: Date[] = [];
  for (const limit of limits) {
    const counted = await consumeRateLimit(limit);
    if (!counted.allowed) throw refusal([counted]);
    resets.push(counted.resetAt);
  }
  return resets;
}

/** 送る 1 回を数え、同じ番号へもう一度送れるようになる時刻(送る間隔が空く時)を返す */
export async function countSend(target: PhoneSendTarget): Promise<{ resendAt: Date }> {
  const [resendAt] = await consumeAll(limitsOf(target));
  return { resendAt };
}

/**
 * 「使われている番号」と答える 1 回を、送る人の上限だけに数える(番号が使用中かを何度も調べさせない)。
 * 番号の上限には数えない: 数えると、他人の番号を打ち続けてその持ち主の送る回数を使い切れる
 */
export async function countInUseAnswer(target: PhoneSendTarget): Promise<void> {
  await consumeAll(senderLimitsOf(target));
}
