// src/lib/cacheTags/limits.mjs — 共有の読みの上限の値の正(素の node の生成器と TS の lib の両方が読む)。
// 寿命の上限の既定は config.ts の既定(fork は src/config/lib/cacheTags.config.ts の maxLifeSeconds で変える、D124)。

/** 寿命(expire、秒)の上限の既定: 1 日(tagged・ttl の両方、D124) */
export const CACHE_MAX_LIFE_SECONDS_DEFAULT = 24 * 60 * 60;

/** 1 つの読みが付けるキャッシュタグの上限(Vercel Runtime Cache の 1 項目は 128 まで、D155) */
export const CACHE_MAX_TAGS_PER_READ = 128;
