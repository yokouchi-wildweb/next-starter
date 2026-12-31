// src/domains/core/phoneVerification — SMS 認証(電話番号の認証、口 phoneVerification = lib phoneVerificationBackend)。認証済みの印は user の列 phoneNumber / phoneVerifiedAt、表はサーバーが照合するコードの phone_verification_codes だけ。中身: ./README.md
// 使うかどうかは機能 phoneVerification の入切(src/featureGate/rules/phoneVerification.ts、上流の既定 閉)。外から値で読むファイルは入切を確かめる
// このバレルは client でも読める物だけ。部品は components/PhoneVerification、hook は hooks/、server の処理は services/server から

export { PHONE_VERIFICATION_OTP_EXPIRY_SECONDS, PHONE_VERIFICATION_OTP_LENGTH } from "./constants";
export {
  PhoneVerificationSchema,
  PhoneVerificationStartSchema,
  type PhoneVerificationInput,
  type PhoneVerificationStartInput,
} from "./entities/phoneVerification";
export { getPhoneVerificationStatus, isPhoneVerified, requirePhoneVerification } from "./utils/phoneVerificationGuard";
