// src/domains/core/wallet/services/server/scenes/balanceChanged.ts
// 場面『残高の変更』(wallet.balanceChanged、段 tx だけ)の宣言と起こす 1 行。一覧 = 生成物 wallet/extensions/walletBalanceChanged.ts
// (閉じたドメインの項目は gate.plugs で外す。項目の側は自分の enabled・when でも絞れる)。走らせ手は lib の runSceneItems

import type { TransactionClient } from "@/lib/drizzle";
import { defineScene, type SceneEntry } from "@/lib/scenes";
import { runSceneItems } from "@/lib/scenes/server";

import type { WalletBalanceChangedEvent } from "@/domains/core/wallet/types/balanceChanged";
import { gate } from "@/featureGate";

import { walletBalanceChanged } from "@/domains/core/wallet/extensions/walletBalanceChanged";

export const walletBalanceChangedScene = defineScene<WalletBalanceChangedEvent>({ name: "wallet.balanceChanged", stages: ["tx"] });

/** 一覧の 1 行(生成物の形のうち読む欄)を場面の項目に写す(label "<ドメイン>/<名前>") */
export function balanceChangedEntries(
  list: readonly { domain: string | null; name: string; plug: SceneEntry<WalletBalanceChangedEvent, TransactionClient>["item"] }[],
): SceneEntry<WalletBalanceChangedEvent, TransactionClient>[] {
  return list.map((entry) => ({ label: `${entry.domain ?? "-"}/${entry.name}`, item: entry.plug }));
}

/** 場面を起こす(呼び手の tx の中、調整の履歴を書いた後。変わった人がいなければ起こさない) */
export async function raiseWalletBalanceChanged(tx: TransactionClient, event: WalletBalanceChangedEvent): Promise<void> {
  if (event.changes.length === 0) return;
  await runSceneItems(walletBalanceChangedScene, balanceChangedEntries(gate.plugs(walletBalanceChanged)), event, tx);
}
