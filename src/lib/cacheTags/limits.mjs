// src/lib/cacheTags/limits.mjs — 共有の読みの上限の値の正(素の node の生成器と TS の lib の両方が読む)。
// 寿命の上限の既定は config.ts の既定(fork は src/config/lib/cacheTags.config.ts の maxLifeSeconds で変える、D124)。

/** 寿命(expire、秒)の上限の既定: 1 日(tagged・ttl の両方、D124) */
export const CACHE_MAX_LIFE_SECONDS_DEFAULT = 24 * 60 * 60;

/** 1 つの読みが付けるキャッシュタグの上限(Vercel Runtime Cache の 1 項目は 128 まで、D155) */
export const CACHE_MAX_TAGS_PER_READ = 128;

/** 置き場の返事を待つ上限の既定(ミリ秒、D113)。fork は config の storeWaitMs で変える */
export const CACHE_STORE_WAIT_MS_DEFAULT = 500;

/** 正規化した鍵(引数の文字列)の長さの上限(字)。超える呼び出しはキャッシュせず直に読む(D126 (4)) */
export const CACHE_MAX_KEY_LENGTH = 4096;
