// src/domains/core/rateLimit/services/server/index.ts
// レート制限の公開の入口(server)。鍵・規則・重みで数える consumeRateLimit / 読むだけの peekRateLimit / 0 に戻す clearRateLimit と、
// カテゴリで数える今の checkRateLimit / getRateLimitStatus(その上に乗る)。README: ../../README.md

export { clearRateLimit, consumeRateLimit, peekRateLimit } from "./rateLimit";
export { checkRateLimit, getRateLimitStatus } from "./wrappers/rateLimitHelper";
export type { ConsumeRateLimitInput, RateLimitKey, RateLimitWindowRule } from "./consume";
export type { RateLimitResult } from "../../constants";
