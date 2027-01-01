// src/domains/core/phoneVerification/services/server/startPhoneVerification.ts

import { PhoneVerificationStartSchema } from "@/domains/core/phoneVerification/entities/phoneVerification";
import { assertPhoneAvailability } from "@/domains/core/user/services/server/helpers/assertPhoneAvailability";
import { DomainError } from "@/lib/errors";
import { getPhoneVerificationAdapter, type PhoneVerificationStartResult } from "@/lib/phoneVerificationBackend/server";

import { PHONE_VERIFICATION_TEXTS } from "../../constants/texts";
import { phoneCodeStore } from "./codeStore";
import { toCallerError } from "./portErrors";
import { assertAllowedCountry, assertWithinLimits, countInUseAnswer, countSend, type PhoneSendTarget } from "./sendGuards";

export type StartPhoneVerificationParams = {
  userId: string;
  input: unknown;
  /** 送る人の IP。分からなければ null */
  ip: string | null;
};

/**
 * 電話番号の確認を始める。
 *
 * 1. 番号の形を確かめる(400)
 * 2. 送ってよい国の番号かを確かめる(400)
 * 3. 間隔と回数の上限を確かめる(429。断る時は数えない)
 * 4. ほかの利用者が使っていないかを確かめる(409。自分の番号は除く。この答えは利用者と IP の上限に数える)。空いていれば送る 1 回を数える
 * 5. 選んだ実装の start を呼び、結果をそのまま返す(画面の側の口が続きに使う)
 */
export async function startPhoneVerification({ userId, input, ip }: StartPhoneVerificationParams): Promise<PhoneVerificationStartResult> {
  const parsed = PhoneVerificationStartSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError(PHONE_VERIFICATION_TEXTS.invalidNumber, { status: 400 });
  }
  const { phoneNumber } = parsed.data;

  assertAllowedCountry(phoneNumber);
  const target: PhoneSendTarget = { userId, phoneNumber, ip };
  await assertWithinLimits(target);
  await assertAvailable(target);
  const { resendAt } = await countSend(target);

  try {
    return await getPhoneVerificationAdapter().bind(phoneCodeStore).start({ userId, phoneNumber, ip, resendAt });
  } catch (error) {
    throw toCallerError(error, "start");
  }
}

async function assertAvailable(target: PhoneSendTarget): Promise<void> {
  try {
    await assertPhoneAvailability({ phoneNumber: target.phoneNumber, excludeUserId: target.userId });
  } catch (error) {
    if (error instanceof DomainError && error.status === 409) await countInUseAnswer(target);
    throw error;
  }
}
