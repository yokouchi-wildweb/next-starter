// src/lib/scrollRestore/config.ts
//
// 戻る・進むの後のスクロールの合わせ直しの設定(既定 + 上書き)。上書きは src/config/lib/scrollRestore.config.ts(@lib-config/scrollRestore)。
// 置き方: src/lib/README.md「設定の届け方」。合成: @/lib/defineConfig

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/scrollRestore";

export type ScrollRestoreConfig = {
  /** 戻る・進むの後、覚えた位置へ届くまで合わせ直す上限(ミリ秒、D157)。過ぎたら届いていなくてもやめる */
  restoreTimeoutMs: number;
};

const defaults: ScrollRestoreConfig = {
  restoreTimeoutMs: 3000,
};

export const scrollRestoreConfigDef = defineConfig(defaults, { label: "scrollRestore" });

/** 上書きのファイルの型(`export default { ... } satisfies ScrollRestoreOverride`) */
export type ScrollRestoreOverride<E extends object = Record<never, never>> = OverrideOf<typeof scrollRestoreConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る) */
export const scrollRestoreConfig: ScrollRestoreConfig = scrollRestoreConfigDef.compose(override);
