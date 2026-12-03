// 生成物・編集不可: pnpm generate registry が src/domains/core/auth/entities/*/drizzle.ts の並びから生成する
// src/domains/core/auth/entities/drizzle.ts
// 登録ごとのフォルダ(entities/<登録名>/drizzle.ts)を集めるだけの入口(import の道を変えないため)。中身は各登録のフォルダに書く

export * from "./authIdentity/drizzle";
export * from "./authIntent/drizzle";
export * from "./authPasswordCredential/drizzle";
export * from "./authProviderInfo/drizzle";
export * from "./authProviderKey/drizzle";
export * from "./authRegistrationTicket/drizzle";
export * from "./authUseGrant/drizzle";
export * from "./authVerificationLink/drizzle";
