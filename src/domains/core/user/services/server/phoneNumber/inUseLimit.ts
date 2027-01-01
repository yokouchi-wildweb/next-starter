// src/domains/core/user/services/server/phoneNumber/inUseLimit.ts
// 本人が SMS なしで書く番号の重複の確かめ。「使われている」(409)の答えだけを利用者と IP で数え、上限に届いたら確かめる前に 429。
// 値は userConfig.account.phoneInUseLimits、数えるのは rateLimit。鍵に IP をそのまま残さない(サーバーの秘密を使う hash)

import { consumeRateLimit, peekRateLimit, type ConsumeRateLimitInput } from "@/domains/core/rateLimit/services/server";
import { userConfig } from "@/domains/user/config";
import { DomainError } from "@/lib/errors";
import { keyedHash } from "@/lib/jwt";

import { assertPhoneAvailability } from "../helpers/assertPhoneAvailability";

export type OwnPhoneCheck = { userId: string; phoneNumber: string; ip: string | null };

function limitsOf({ userId, ip }: OwnPhoneCheck): ConsumeRateLimitInput[] {
  const { perUser, perIp } = userConfig.account.phoneInUseLimits;
  const rule = ({ max, windowSeconds }: typeof perUser) => ({ window: "fixed", windowSeconds, limit: max }) as const;
  return [
    { key: { scope: "user.phoneInUseUser", identifier: userId }, rule: rule(perUser) },
    ...(ip ? [{ key: { scope: "user.phoneInUseIp", identifier: keyedHash("user.phoneInUse", ip) }, rule: rule(perIp) }] : []),
  ];
}

const refusal = () => new DomainError("電話番号を確かめられる回数の上限に達しました。時間をおいてお試しください。", { status: 429 });

/** ほかの利用者が使っていれば 409。その答えが上限に届いた後は、使われているかを言わずに 429 */
export async function assertOwnPhoneAvailable(check: OwnPhoneCheck): Promise<void> {
  const limits = limitsOf(check);
  const seen = await Promise.all(limits.map((limit) => peekRateLimit(limit)));
  if (seen.some(({ allowed }) => !allowed)) throw refusal();
  try {
    await assertPhoneAvailability({ phoneNumber: check.phoneNumber, excludeUserId: check.userId });
  } catch (error) {
    if (!(error instanceof DomainError) || error.status !== 409) throw error;
    const counted = await Promise.all(limits.map((limit) => consumeRateLimit(limit)));
    // 読んだ後に同時の要求が上限まで数えた
    if (counted.some(({ allowed }) => !allowed)) throw refusal();
    throw error;
  }
}
