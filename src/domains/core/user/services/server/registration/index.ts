// src/domains/core/user/services/server/registration/index.ts

// 本登録フォームの送信で利用者を作る・戻す書き手(auth の createWithIdentity だけが呼ぶ。仮の行は作らない)
export * from "./createSignupUser";
// 登録完了のメール(auth の本登録の送信がコミットの後に呼ぶ)
export * from "./sendRegistrationCompleteMail";
