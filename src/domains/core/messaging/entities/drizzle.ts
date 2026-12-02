// 生成物・編集不可: pnpm generate registry が src/domains/core/messaging/entities/*/drizzle.ts の並びから生成する
// src/domains/core/messaging/entities/drizzle.ts
// 登録ごとのフォルダ(entities/<登録名>/drizzle.ts)を集めるだけの入口(import の道を変えないため)。中身は各登録のフォルダに書く

export * from "./messageDelivery/drizzle";
export * from "./messageDispatch/drizzle";
export * from "./messageDispatchRecipient/drizzle";
export * from "./messageEndpoint/drizzle";
export * from "./messageEvent/drizzle";
export * from "./messageIdempotencyKey/drizzle";
export * from "./messageInboxItem/drizzle";
export * from "./messageInboxRead/drizzle";
export * from "./messageInboxReadState/drizzle";
export * from "./messageOverride/drizzle";
export * from "./messagePreference/drizzle";
export * from "./messagePromotionConsent/drizzle";
export * from "./messagePromotionConsentEvent/drizzle";
export * from "./messagePromotionConsentText/drizzle";
export * from "./messageSubscriberCursor/drizzle";
export * from "./messageSubscriberFailure/drizzle";
export * from "./messageSuppression/drizzle";
export * from "./messageTemplate/drizzle";
export * from "./messageTemplateVersion/drizzle";
