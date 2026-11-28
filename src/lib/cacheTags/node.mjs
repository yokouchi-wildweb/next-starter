// src/lib/cacheTags/node.mjs
// 入口 "./node": Next の外の道具(scripts/structure/cache・domain の宣言の検査)が読む、共有の読みの上限の値(正は ./limits.mjs)。
export { CACHE_MAX_KEY_LENGTH, CACHE_MAX_LIFE_SECONDS_DEFAULT, CACHE_MAX_TAGS_PER_READ, CACHE_STORE_WAIT_MS_DEFAULT } from "./limits.mjs";
