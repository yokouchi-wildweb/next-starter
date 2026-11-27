// src/lib/cacheTags/config.ts — 共有の読みの設定(既定 + src/config/lib/cacheTags.config.ts の上書き)。説明: README.md
// 生成器(scripts/structure/cache)は同じ上書きのファイルを構文木で読む(素の node は TS を import しない)。

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/cacheTags";

import { CACHE_MAX_LIFE_SECONDS_DEFAULT, CACHE_STORE_WAIT_MS_DEFAULT } from "./limits.mjs";

export type CacheTagsConfig = {
  /** 宣言の寿命(expire、秒)の上限。tagged・ttl の両方に当たる(寿命は必ず有限、D124)。リテラルの正の整数で書く */
  maxLifeSeconds: number;
  /** 置き場の返事を待つ上限(ミリ秒、正の整数)。超えたら記録 1 行 + DB を直に読む。読みの本体が始まった後は切らない(D108・D113) */
  storeWaitMs: number;
};

const defaults: CacheTagsConfig = { maxLifeSeconds: CACHE_MAX_LIFE_SECONDS_DEFAULT, storeWaitMs: CACHE_STORE_WAIT_MS_DEFAULT };

const schema = {
  "~standard": {
    version: 1 as const,
    vendor: "cacheTags",
    validate: (value: unknown) => {
      const config = (value ?? {}) as Partial<CacheTagsConfig>;
      const issues = (["maxLifeSeconds", "storeWaitMs"] as const)
        .filter((key) => !(Number.isInteger(config[key]) && (config[key] as number) > 0))
        .map((key) => ({ message: `${key} は正の整数にしてください`, path: [key] }));
      return issues.length === 0 ? { value: value as CacheTagsConfig } : { issues };
    },
  },
};

export const cacheTagsConfigDef = defineConfig(defaults, { label: "cacheTags", schema });

/** 上書きのファイル(src/config/lib/cacheTags.config.ts)の型 */
export type CacheTagsOverride<E extends object = {}> = OverrideOf<typeof cacheTagsConfigDef, E>;

export const cacheTagsConfig: CacheTagsConfig = cacheTagsConfigDef.compose(override);
