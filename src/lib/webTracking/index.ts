// src/lib/webTracking/index.ts

export { decideWebTrackingAllowed, getWebTrackingConsent, isWebTrackingAllowed, isWebTrackingPending, setWebTrackingConsent, subscribeWebTrackingConsent } from "./consent";
export { useWebTrackingConsent } from "./useWebTrackingConsent";
export { sendWhenAllowed, trackEvent, type WhenAllowed } from "./hub";
export { WebTrackingProvider } from "./WebTrackingProvider";
export type { WebTracker, WebTrackingCategory, WebTrackingConfig, WebTrackingConsent, WebTrackingPage, WebTrackingRule, WebTrackingRules } from "./types";
export type { WebTrackingOverride } from "./config";
