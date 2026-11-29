// src/domains/core/phoneVerification/constants/index.ts

/**
 * OTPコードの桁数
 */
export const PHONE_VERIFICATION_OTP_LENGTH = 6;

/**
 * OTPの有効期限（秒）
 * Firebase Phone Authのデフォルトは5分
 */
export const PHONE_VERIFICATION_OTP_EXPIRY_SECONDS = 300;

/**
 * Firebase Phone Auth の reCAPTCHA の置き場の id(根の常駐の部品 plugs/rootMounts/recaptchaSlot.tsx が描き、usePhoneVerification が読む)
 */
export const PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID = "phone-verification-recaptcha";
