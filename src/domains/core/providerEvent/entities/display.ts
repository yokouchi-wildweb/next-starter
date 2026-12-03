// 生成物・編集不可: pnpm generate registry が src/domains/core/providerEvent/entities/providerEventReceipt/entity.json から生成する
// client に出す表示用の写し(秘密・内部の項目は持たない)。詳細: src/lib/domain/README.md

import type { DomainDisplay } from "@/lib/domain";

export const domainDisplay: DomainDisplay = {
  "singular": "provider_event_receipt",
  "plural": "provider_event_receipts",
  "label": "提供元の出来事",
  "fields": [],
  "relations": [],
  "searchFields": [],
  "useCreatedAt": false,
  "useUpdatedAt": false,
  "useSoftDelete": false
};
