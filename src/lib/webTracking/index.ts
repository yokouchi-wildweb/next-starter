// src/lib/webTracking/index.ts

export { decideWebTrackingAllowed, getWebTrackingConsent, isWebTrackingAllowed, setWebTrackingConsent, subscribeWebTrackingConsent } from "./consent";
export { useWebTrackingConsent } from "./useWebTrackingConsent";
export { trackEvent } from "./hub";
export { WebTrackingProvider } from "./WebTrackingProvider";
export type { WebTracker, WebTrackingCategory, WebTrackingConfig, WebTrackingConsent, WebTrackingPage, WebTrackingRule, WebTrackingRules } from "./types";
export type { WebTrackingOverride } from "./config";
