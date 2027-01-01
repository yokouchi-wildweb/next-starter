// src/domains/core/user/services/server/phoneNumber/updateOwnPhoneNumber.ts
// 本人が SMS 認証なしで電話番号を登録・変更・消す(設定の議会 D122・L1.39)。
// 番号は DB だけに書き、認証の印 phoneVerifiedAt は null にする(印を付けるのは SMS での確認と管理者の保存。番号は提供元のアカウントに結ばない)。
// 受け付ける条件(一覧に phone があり SMS 認証が閉)は呼び手の route が確かめる

import { z } from "zod";

import type { User } from "@/domains/core/user/entities";
import { PhoneNumberSchema } from "@/domains/core/user/entities/phoneNumber";
import { normalizePhoneNumber } from "@/domains/core/user/utils/phoneNumber";
import { DomainError } from "@/lib/errors";

import { userBase } from "../userBase";
import { assertOwnPhoneAvailable } from "./inUseLimit";

const OwnPhoneNumberSchema = z.object({
  phoneNumber: PhoneNumberSchema.nullable(),
});

export type UpdateOwnPhoneNumberParams = {
  userId: string;
  /** { phoneNumber: E.164 の文字列 | null(消す) }。検証前の値 */
  input: unknown;
  /** 要求の IP。分からなければ null */
  ip: string | null;
};

export type UpdateOwnPhoneNumberResult = {
  phoneNumber: string | null;
  phoneVerifiedAt: Date | null;
};

/**
 * 本人の電話番号を書く。同じ番号なら何も書かない。他の利用者が使う番号は 409(答えた回数に上限があり、届いたら 429)。
 * 書くときは base.update を通す(監査が素通りしない)
 */
export async function updateOwnPhoneNumber({ userId, input, ip }: UpdateOwnPhoneNumberParams): Promise<UpdateOwnPhoneNumberResult> {
  const parsed = OwnPhoneNumberSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError(parsed.error.errors[0]?.message ?? "入力内容が不正です", { status: 400 });
  }
  const { phoneNumber } = parsed.data;

  const current = await userBase.get(userId);
  if (!current) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }
  const currentNumber = current.phoneNumber ? normalizePhoneNumber(current.phoneNumber) : null;
  if (currentNumber === phoneNumber) {
    return { phoneNumber: current.phoneNumber ?? null, phoneVerifiedAt: current.phoneVerifiedAt ?? null };
  }

  if (phoneNumber) {
    await assertOwnPhoneAvailable({ userId, phoneNumber, ip });
  }

  const updated = await userBase.update(userId, {
    phoneNumber,
    phoneVerifiedAt: null,
    updatedAt: new Date(),
  } as Partial<User>);
  if (!updated) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }
  return { phoneNumber: updated.phoneNumber ?? null, phoneVerifiedAt: updated.phoneVerifiedAt ?? null };
}
