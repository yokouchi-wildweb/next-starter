// src/lib/mail/node.ts
// 入口 "./node": 口 mail の契約と、送らずに残す fake(読み手はテストと道具だけ)

export { CONTRACT_REACT_TEXT, mailContract } from "./contract";
export type { ContractFailure, ContractMail, MailContractSubject } from "./contract";
export { createFakeMail } from "./fake";
export type { FakeMail } from "./fake";
