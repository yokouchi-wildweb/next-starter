// src/lib/clarity/config.ts
//
// Microsoft Clarity(画面の録画)の設定(既定 + 上書き)。上書きは src/config/lib/clarity.config.ts(@lib-config/clarity)。
// ID は公開の値: 上書きに process.env.NEXT_PUBLIC_* をその字面で書く。送ってよいかはここでは決めない(@/lib/webTracking の関門の区分 recording)

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/clarity";

export type ClarityConfig = {
  /** プロジェクトの ID。空 = 使わない */
  projectId: string;
};

const defaults: ClarityConfig = { projectId: "" };

export const clarityConfigDef = defineConfig(defaults, { label: "clarity" });

/** 上書きのファイルの型(`export default { ... } satisfies ClarityOverride`) */
export type ClarityOverride<E extends object = Record<never, never>> = OverrideOf<typeof clarityConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る) */
export const clarityConfig: ClarityConfig = clarityConfigDef.compose(override);
