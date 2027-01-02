// src/lib/googleTag/index.ts

export { GOOGLE_ADS_CONVERSIONS, trackGoogleAdsConversion, type GoogleAdsConversionKey } from "./conversions";
export { resolveLinkCampaign, type GoogleTagChannelDefinition, type GoogleTagChannelSource } from "./landing";
export { useGoogleAdsConversion } from "./useGoogleAdsConversion";
export { wireGoogleTag } from "./wire";
export type { GoogleTagOverride } from "./config";
