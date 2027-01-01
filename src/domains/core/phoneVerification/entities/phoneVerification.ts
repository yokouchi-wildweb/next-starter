// src/domains/core/phoneVerification/entities/phoneVerification.ts

import { z } from "zod";
import { PhoneNumberSchema } from "@/domains/core/user/entities/phoneNumber";

const proofValueSchema = z.string({ required_error: "認証の証しが不足しています" }).trim().min(1, { message: "認証の証しが不足しています" });

/**
 * 確認を始めるリクエストのスキーマ
 */
export const PhoneVerificationStartSchema = z.object({
  phoneNumber: PhoneNumberSchema,
});

/**
 * 電話番号検証リクエストのスキーマ。proof = 画面の側の口が返した証し(lib phoneVerificationBackend の PhoneVerificationProof)
 */
export const PhoneVerificationSchema = z.object({
  phoneNumber: PhoneNumberSchema,
  proof: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("token"), token: proofValueSchema }),
    z.object({ kind: z.literal("code"), challengeId: proofValueSchema, code: proofValueSchema }),
  ]),
});

export type PhoneVerificationStartInput = z.infer<typeof PhoneVerificationStartSchema>;
export type PhoneVerificationInput = z.infer<typeof PhoneVerificationSchema>;
