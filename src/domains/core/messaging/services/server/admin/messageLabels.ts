// src/domains/core/messaging/services/server/admin/messageLabels.ts
//
// 連絡の鍵 → 定義の label(上書きの後)。鍵ごとに 1 度だけ読む。
// 読めなければ null(名前が出ないだけで画面は止めない)。失敗は覚えず、次に読み直す

import type { MessageRegistryEntry } from "@/lib/messaging";

import { createSharedLoad } from "@/utils/sharedLoad";

export function createMessageLabelReader(registry: Readonly<Record<string, MessageRegistryEntry>>) {
  const loads = new Map<string, () => Promise<string | null>>();
  return async (messageKey: string): Promise<string | null> => {
    const entry = registry[messageKey];
    if (!entry) return null;
    let load = loads.get(messageKey);
    if (!load) {
      load = createSharedLoad(async () => {
        const [{ message }, override] = await Promise.all([entry.definition(), entry.override ? entry.override() : null]);
        return override?.messageOverride?.label ?? message.label ?? null;
      });
      loads.set(messageKey, load);
    }
    return load().catch(() => null);
  };
}
