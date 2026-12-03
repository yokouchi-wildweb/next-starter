// src/domains/core/user/services/server/lifecycle/lostOnRejoin.ts
// 退会者が戻った時に戻らない物の一覧(D63 (3))。受け口 userLifecycle の開いた項目が宣言する lostOnRejoin を一覧の順に並べる。
// 読み手 = auth の戻りの本登録フォームの見せ方(登録の券の見せ方)

import { userLifecycle } from "@/domains/core/user/extensions/userLifecycle";

import type { UserLifecycleEntry } from "./runLifecycleItems";

/** 一覧から戻らない物の行(閉じた項目・宣言の無い項目は出さない、同じ行は 1 つ) */
export function lostOnRejoinOf(entries: readonly UserLifecycleEntry[]): string[] {
  const lines: string[] = [];
  for (const entry of entries) {
    if (!(entry.plug.enabled?.() ?? true)) continue;
    const line = entry.plug.lostOnRejoin?.trim();
    if (line && !lines.includes(line)) lines.push(line);
  }
  return lines;
}

/** 今の項目の戻らない物の行 */
export function listLostOnRejoin(): string[] {
  return lostOnRejoinOf(userLifecycle);
}
