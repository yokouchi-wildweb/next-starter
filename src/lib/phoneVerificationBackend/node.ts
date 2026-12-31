// src/lib/phoneVerificationBackend/node.ts
// 入口 "./node": 口 phoneVerification の契約と、記憶の中の fake・コードの置き場(読み手はテストと道具だけ)

export { phoneVerificationContract } from "./contract";
export type { PhoneVerificationContractSubject } from "./contract";
export { createFakePhoneVerification } from "./fake";
export type { FakePhoneVerification } from "./fake";
export { createMemoryPhoneCodeStore } from "./memoryStore";
export type { MemoryPhoneCodeStore } from "./memoryStore";
