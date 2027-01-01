// src/domains/core/user/entities/phoneNumber.ts

import { isValidE164, normalizePhoneNumber } from "@/domains/core/user/utils/phoneNumber";
import { z } from "zod";

/** 外から来た電話番号。E.164 だけを受け、1 つの番号を 1 つの形(normalizePhoneNumber)にして返す。番号を受ける口は全部これを使う */
export const PhoneNumberSchema = z
  .string({ required_error: "電話番号を入力してください" })
  .trim()
  .refine(isValidE164, { message: "電話番号はE.164形式で入力してください" })
  .transform(normalizePhoneNumber);
