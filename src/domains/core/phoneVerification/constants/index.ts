// src/domains/core/phoneVerification/constants/index.ts

/**
 * OTPコードの桁数
 */
export const PHONE_VERIFICATION_OTP_LENGTH = 6;

/**
 * OTPの有効期限（秒）
 */
export const PHONE_VERIFICATION_OTP_EXPIRY_SECONDS = 300;

/**
 * 人の確認(reCAPTCHA)の置き場の id(根の常駐の部品 plugs/rootMounts/recaptchaSlot.tsx が描き、usePhoneVerification が口に渡す)
 */
export const PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID = "phone-verification-recaptcha";
