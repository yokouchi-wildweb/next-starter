// src/domains/core/phoneVerification/services/client/phoneVerification.ts

"use client";

import axios from "axios";
import { normalizeHttpError } from "@/lib/errors";
import type { PhoneVerificationStartResult } from "@/lib/phoneVerificationBackend/client";

import type { PhoneVerificationInput, PhoneVerificationStartInput } from "../../entities/phoneVerification";

const START_ENDPOINT = "/api/phone-verification/start";
const VERIFY_ENDPOINT = "/api/phone-verification/verify";

export type VerifyPhoneResponse = {
  phoneNumber: string;
  phoneVerifiedAt: string;
};

/**
 * 電話番号の確認を始める。結果は画面の側の口の requestCode がそのまま返す
 */
export async function startPhoneVerification(payload: PhoneVerificationStartInput): Promise<PhoneVerificationStartResult> {
  try {
    const response = await axios.post<PhoneVerificationStartResult>(START_ENDPOINT, payload);
    return response.data;
  } catch (error) {
    throw normalizeHttpError(error, "電話番号の確認を始められませんでした");
  }
}

/**
 * 証しをサーバーで照らし、電話番号を保存する
 */
export async function verifyPhone(payload: PhoneVerificationInput): Promise<VerifyPhoneResponse> {
  try {
    const response = await axios.post<VerifyPhoneResponse>(VERIFY_ENDPOINT, payload);
    return response.data;
  } catch (error) {
    throw normalizeHttpError(error, "電話番号の検証に失敗しました");
  }
}
