// src/domains/core/coupon/plugs/storageObjectPurposes/coupon.ts
// coupon のファイル用途（core の登録の entity.json は pnpm generate domain の対象外なのでここに書く）。用途 ID は改名できない（ref とオブジェクトのパスに入るため）。型と規則: src/lib/storage/README.md

import "server-only";

import { storageObjectConfig } from "@/domains/storageObject/config";
import type { StoragePurposeMap } from "@/lib/storage";

export const purposes = {
  "coupon.image_url": {
    visibility: "public",
    maxBytes: storageObjectConfig.defaultMaxBytesByPreset.images,
    contentTypes: ["image/*"],
    upload: { allow: { roleCategories: ["admin"] } },
    metadata: "strip",
  },
} satisfies StoragePurposeMap;
