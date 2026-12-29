// src/domains/core/purchaseRequest/services/server/scenes/completed.ts
// 場面『購入の完了』(purchaseRequest.completed、段 tx だけ)の宣言と起こす 1 行。一覧 = 生成物 purchaseRequest/extensions/purchaseRequestCompleteHooks.ts
// (閉じたドメインの項目は gate.plugs で外す。項目の側は自分の enabled・when でも絞れる)。走らせ手は lib の runSceneItems

import type { TransactionClient } from "@/lib/drizzle";
import { defineScene, type SceneEntry } from "@/lib/scenes";
import { runSceneItems } from "@/lib/scenes/server";

import type { PurchaseCompletedEvent, PurchaseCompletedItem } from "@/domains/core/purchaseRequest/types/completed";
import { gate } from "@/featureGate";

import { purchaseRequestCompleteHooks } from "@/domains/core/purchaseRequest/extensions/purchaseRequestCompleteHooks";

export const purchaseCompletedScene = defineScene<PurchaseCompletedEvent>({ name: "purchaseRequest.completed", stages: ["tx"] });

/** 一覧の 1 行(生成物の形のうち読む欄)を場面の項目に写す(label "<ドメイン>/<名前>"、order の昇順。同じ order は一覧の順) */
export function purchaseCompletedEntries(
  list: readonly { domain: string | null; name: string; plug: PurchaseCompletedItem }[],
): SceneEntry<PurchaseCompletedEvent, TransactionClient>[] {
  return list
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (a.entry.plug.order ?? 0) - (b.entry.plug.order ?? 0) || a.index - b.index)
    .map(({ entry }) => ({ label: `${entry.domain ?? "-"}/${entry.name}`, item: entry.plug }));
}

/** 場面を起こす(completePurchase の tx の中、ウォレット・クーポンの後、マイルストーンの評価の前) */
export async function raisePurchaseCompleted(tx: TransactionClient, event: PurchaseCompletedEvent): Promise<void> {
  await runSceneItems(purchaseCompletedScene, purchaseCompletedEntries(gate.plugs(purchaseRequestCompleteHooks)), event, tx);
}
