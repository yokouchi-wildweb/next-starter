// src/domains/core/phoneVerification/services/server/verifyPhone.ts

import { isAppAccount } from "@/domains/core/auth/services/server/identity";
import { PhoneVerificationSchema } from "@/domains/core/phoneVerification/entities/phoneVerification";
import { updatePhoneVerified } from "@/domains/core/user/services/server/phoneVerification";
import { DomainError } from "@/lib/errors";
import { getPhoneVerificationAdapter, type ConfirmedPhone } from "@/lib/phoneVerificationBackend/server";

import { phoneCodeStore } from "./codeStore";
import { errorNameOf, toCallerError } from "./portErrors";

export type VerifyPhoneParams = {
  /** セッションの利用者。番号を書くのはこの人だけ */
  userId: string;
  input: unknown;
};

export type VerifyPhoneResult = {
  phoneNumber: string;
  phoneVerifiedAt: Date;
};

/**
 * 電話番号の証しを照らし、確かめた番号をセッションの利用者に書く。
 *
 * 1. 入力の形を確かめる(400)
 * 2. 選んだ実装の confirm で証しを照らす(通らなければ 400)
 * 3. user の updatePhoneVerified で書く(ほかの利用者が使っていれば 409)
 * 4. 書けても書けなくても、確認のために提供元に出来た一時のアカウントを片づける。
 *    ここで片づけないと、次の確認からは前からあるアカウントに見えて消せない
 */
export async function verifyPhone({ userId, input }: VerifyPhoneParams): Promise<VerifyPhoneResult> {
  const parsed = PhoneVerificationSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError("入力内容が不正です", { status: 400 });
  }
  const { phoneNumber, proof } = parsed.data;

  let confirmed: ConfirmedPhone;
  try {
    confirmed = await getPhoneVerificationAdapter().bind(phoneCodeStore).confirm({ userId, phoneNumber, proof });
  } catch (error) {
    throw toCallerError(error, "confirm");
  }

  try {
    return await updatePhoneVerified({ userId, phoneNumber: confirmed.phoneNumber });
  } finally {
    await discardQuietly(confirmed);
  }
}

/** 片づけの失敗で答えを変えない(口の約束では投げないが、投げる実装でも書き込みの結果を返す) */
async function discardQuietly(confirmed: ConfirmedPhone): Promise<void> {
  try {
    await confirmed.discard({ isAppAccount });
  } catch (error) {
    console.warn("[phoneVerification] failed to discard the temporary account", { error: errorNameOf(error) });
  }
}
