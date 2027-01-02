// src/config/lib/clarity.config.ts
// Microsoft Clarity(画面の録画)の設定の上書き(@lib-config/clarity)。キーと既定: src/lib/clarity/config.ts
// ID を入れただけでは録画しない。src/config/lib/webTracking.config.ts の区分 recording で開ける
import type { ClarityOverride } from "@/lib/clarity";

export default {
  projectId: process.env.NEXT_PUBLIC_MICROSOFT_CLARITY_ID,
} satisfies ClarityOverride;
