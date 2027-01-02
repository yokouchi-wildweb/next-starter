// src/lib/mail/node.ts
// 入口 "./node": 口 mail の契約と、送らずに残す fake と、差出人が見本のままかの見分け(読み手はテストと道具だけ)

export { CONTRACT_REACT_TEXT, mailContract } from "./contract";
export type { ContractFailure, ContractMail, MailContractSubject } from "./contract";
export { createFakeMail } from "./fake";
export type { FakeMail } from "./fake";
export { isDefaultFromPlaceholder, isPlaceholderSender } from "./placeholderSender";
