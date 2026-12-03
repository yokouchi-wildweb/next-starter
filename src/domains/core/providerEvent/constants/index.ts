// src/domains/core/providerEvent/constants/index.ts

/** 処理を終えた受け取りの記録を残す日数(過ぎたら expiryRules の項目 processedReceipts が消す。未処理の行は消さない) */
export const PROCESSED_RECEIPT_RETENTION_DAYS = 30;

/** 処理の失敗の上限(達した行は後で流す側が拾わない = 隔離。processed_at は null のまま残る) */
export const RECEIPT_MAX_ATTEMPTS = 10;
