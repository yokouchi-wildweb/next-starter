// src/lib/drizzle/entryKick.ts
// 入口の合図(D252): 入口(routeFactory・cron の route・task の走らせ手)が本体を runWithEntryKicks で包み、本体の中で積んだ合図
// (tx の道の送信の kick・送り箱の kickOutbox)を本体の後にまとめて出す。本体が投げても出す。
// 合図は何度出しても・行が戻っていても壊れない物だけ(行を claim してから動かす。無い行は何もしない)。届かなくても掃き出し・送り箱の cron が拾う。
// 確定の後の待ち行列(afterCommit.ts)とは別: あちらは一番外の確定を待ち、戻れば捨てる(戻った書き込みに基づく処理を走らせない)。
// 合図は確定を待たずに本体の後に出す(本体の中の取引は全部終わっている)

import { AsyncLocalStorage } from "node:async_hooks";

/** 合図 1 つ(label = 失敗の記録に出す名前) */
export type EntryKick = { label: string; run: () => Promise<void> };

const kickStore = new AsyncLocalStorage<EntryKick[]>();

/** 合図を今の入口に積む。入口の外なら積まずに false(掃き出し・cron が届ける) */
export function queueEntryKick(kick: EntryKick): boolean {
  const kicks = kickStore.getStore();
  if (!kicks) return false;
  kicks.push(kick);
  return true;
}

/** 入口の本体を合図の範囲で走らせ、本体の後(投げても)に積んだ合図を順に出す。合図の失敗は記録して続ける(投げない) */
export async function runWithEntryKicks<T>(body: () => Promise<T>): Promise<T> {
  const kicks: EntryKick[] = [];
  try {
    return await kickStore.run(kicks, body);
  } finally {
    await kickStore.exit(async () => {
      for (const kick of kicks) {
        try {
          await kick.run();
        } catch (error) {
          console.error(JSON.stringify({ level: "warn", lib: "drizzle", event: "entry kick failed", label: kick.label, error: error instanceof Error ? error.name : "unknown" }));
        }
      }
    });
  }
}
