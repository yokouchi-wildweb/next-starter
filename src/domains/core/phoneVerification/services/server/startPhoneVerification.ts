// src/domains/core/phoneVerification/services/server/startPhoneVerification.ts

import { PhoneVerificationStartSchema } from "@/domains/core/phoneVerification/entities/phoneVerification";
import { assertPhoneAvailability } from "@/domains/core/user/services/server/helpers/assertPhoneAvailability";
import { DomainError } from "@/lib/errors";
import { getPhoneVerificationAdapter, type PhoneVerificationStartResult } from "@/lib/phoneVerificationBackend/server";

import { PHONE_VERIFICATION_TEXTS } from "../../constants/texts";
import { phoneCodeStore } from "./codeStore";
import { toCallerError } from "./portErrors";
import { assertAllowedCountry, countSend } from "./sendGuards";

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
 * 3. ほかの利用者が使っていないかを確かめる(409。自分の番号は除く)
 * 4. 間隔と回数の上限を確かめて、この 1 回を数える(429。断る時は数えない)
 * 5. 選んだ実装の start を呼び、結果をそのまま返す(画面の側の口が続きに使う)
 */
export async function startPhoneVerification({ userId, input, ip }: StartPhoneVerificationParams): Promise<PhoneVerificationStartResult> {
  const parsed = PhoneVerificationStartSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError(PHONE_VERIFICATION_TEXTS.invalidNumber, { status: 400 });
  }
  const { phoneNumber } = parsed.data;

  assertAllowedCountry(phoneNumber);
  await assertPhoneAvailability({ phoneNumber, excludeUserId: userId });
  const { resendAt } = await countSend({ userId, phoneNumber, ip });

  try {
    return await getPhoneVerificationAdapter().bind(phoneCodeStore).start({ userId, phoneNumber, ip, resendAt });
  } catch (error) {
    throw toCallerError(error, "start");
  }
}
