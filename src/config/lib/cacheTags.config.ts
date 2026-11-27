// src/config/lib/cacheTags.config.ts — src/lib/cacheTags の設定の上書き(fork が書く。空 = 既定のまま)。キー: src/lib/cacheTags/README.md
// 寿命の上限を変える: `export default { maxLifeSeconds: 3600 } satisfies CacheTagsOverride;`(リテラルの正の整数。生成器がこのファイルを構文木で読む)
import type { CacheTagsOverride } from "@/lib/cacheTags";

export default {} satisfies CacheTagsOverride;
