// src/domains/core/user/services/server/registration/index.ts

// 本登録
export * from "./registerFromAuth";
export * from "./activate";
export * from "./sendRegistrationCompleteMail";

// 身元つきの利用者を引く・作る書き手 (auth の createWithIdentity だけが呼ぶ)
export * from "./createIdentityUser";

// 仮登録
export * from "./preRegisterFromAuth";
export * from "./setPending";
