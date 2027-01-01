// src/domains/core/user/services/server/helpers/assertPhoneAvailability.ts

import { and, inArray, ne } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import { phoneNumberForms } from "@/domains/core/user/utils/phoneNumber";
import { db } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";

export type AssertPhoneAvailabilityParams = {
  phoneNumber: string;
  excludeUserId?: string;
  errorMessage?: string;
};

/**
 * 指定した電話番号が他のユーザーに使用されていないことを検証する。
 * 前に +810… の形で保存した行にも当たる。退会・論理削除の行も数える: 凍結された人の番号は消した後も残り、一意の列 phone_number も全部の行を数える。
 * excludeUserId を指定した場合、そのユーザーは除外して検証する（自身の電話番号更新時用）。
 */
export async function assertPhoneAvailability({
  phoneNumber,
  excludeUserId,
  errorMessage,
}: AssertPhoneAvailabilityParams): Promise<void> {
  const conditions = [inArray(UserTable.phoneNumber, phoneNumberForms(phoneNumber))];

  if (excludeUserId) {
    conditions.push(ne(UserTable.id, excludeUserId));
  }

  const [existing] = await db
    .select({ id: UserTable.id })
    .from(UserTable)
    .where(and(...conditions))
    .limit(1);

  if (existing) {
    throw new DomainError(errorMessage ?? "この電話番号は既に使用されています", { status: 409 });
  }
}
