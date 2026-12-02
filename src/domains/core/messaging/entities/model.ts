// 生成物・編集不可: pnpm generate registry が src/domains/core/messaging/entities/*/model.ts の並びから生成する
// src/domains/core/messaging/entities/model.ts
// 登録ごとのフォルダ(entities/<登録名>/model.ts)を集めるだけの入口(import の道を変えないため)。中身は各登録のフォルダに書く

export * from "./messageDelivery/model";
export * from "./messageDispatch/model";
export * from "./messageDispatchRecipient/model";
export * from "./messageEndpoint/model";
export * from "./messageEvent/model";
export * from "./messageIdempotencyKey/model";
export * from "./messageInboxItem/model";
export * from "./messageInboxRead/model";
export * from "./messageInboxReadState/model";
export * from "./messageOverride/model";
export * from "./messagePreference/model";
export * from "./messagePromotionConsent/model";
export * from "./messagePromotionConsentEvent/model";
export * from "./messagePromotionConsentText/model";
export * from "./messageSubscriberCursor/model";
export * from "./messageSubscriberFailure/model";
export * from "./messageSuppression/model";
export * from "./messageTemplate/model";
export * from "./messageTemplateVersion/model";
