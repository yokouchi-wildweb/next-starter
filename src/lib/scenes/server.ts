// src/lib/scenes/server.ts
// 場面の走らせ手(1 つ。user の runLifecycleItems を持ち上げた物、D250)。一覧は渡す(lib は domain も生成の一覧も読まない)。
// 順: 項目の形の検査(宣言に無い段・required が boolean でない = プログラムの誤り、投げる)→ enabled と when で絞る →
//   required の tx の段(一覧の順、投げれば呼び手の取引ごと戻る)→ 任意の tx の段(項目ごとに savepoint。失敗はそこだけ戻して記録し、
//   その項目が積んだ確定の後の処理と自分の afterCommit の段は捨てる)→ 残った項目の afterCommit の段を確定の後の待ち行列に積む
// 走らせている間は場面の名前を within の並びに積み(場面の中から起きた場面に渡す)、tx の段は印の中で走らせる(提供元の口を得る所が見て投げる)

import { AsyncLocalStorage } from "node:async_hooks";

import { queueAfterCommit, runInSavepoint, type TransactionClient } from "@/lib/drizzle";

import type { SceneDeclaration, SceneEntry, SceneItem, SceneMeta } from "./index";

const withinStore = new AsyncLocalStorage<readonly string[]>();
const txStageStore = new AsyncLocalStorage<{ label: string }>();

/** 今走っている場面の名前の並び(外 → 内)。場面の外は空 */
export function currentSceneWithin(): readonly string[] {
  return withinStore.getStore() ?? [];
}

/** 項目の tx の段を印の中で走らせる(label = "<場面>:<項目>") */
export function runInSceneTxStage<T>(label: string, fn: () => Promise<T>): Promise<T> {
  return txStageStore.run({ label }, fn);
}

/** いま場面の tx の段の中なら、その label。外なら null(確定の後の段・ふつうの処理) */
export function currentSceneTxStage(): string | null {
  return txStageStore.getStore()?.label ?? null;
}

function checkEntry<E>(scene: SceneDeclaration<E>, entry: SceneEntry<E, TransactionClient>): void {
  const item: SceneItem<E, TransactionClient> = entry.item;
  if (typeof item.required !== "boolean") {
    throw new Error(`scenes: 項目 ${entry.label}(場面 ${scene.name})に required(true / false)が無い。既定は無いので必ず書く`);
  }
  for (const stage of ["tx", "afterCommit"] as const) {
    if (item[stage] !== undefined && !scene.stages.includes(stage)) {
      throw new Error(`scenes: 項目 ${entry.label} が場面 ${scene.name} の宣言に無い段 ${stage} を持つ(宣言の段: ${scene.stages.join(", ")})`);
    }
  }
}

/**
 * 場面の項目を走らせる。tx = 呼び手の取引(afterCommit の段・任意の項目の中で積んだ物は一番外の確定を待つので、
 * 一番外は確定の後の待ち行列の範囲(withAfterCommit)で開いてあること。afterCommit の段を持つ項目があるのに範囲の外なら投げる)
 */
export async function runSceneItems<E>(
  scene: SceneDeclaration<E>,
  entries: readonly SceneEntry<E, TransactionClient>[],
  event: E,
  tx: TransactionClient,
): Promise<void> {
  for (const entry of entries) checkEntry(scene, entry);
  const outer = currentSceneWithin();
  const meta: SceneMeta = { within: outer };
  const active = entries.filter((entry) => (entry.item.enabled?.() ?? true) && (entry.item.when?.(event, meta) ?? true));
  if (active.length === 0) return;
  const labelOf = (entry: SceneEntry<E, TransactionClient>) => `${scene.name}:${entry.label}`;

  await withinStore.run([...outer, scene.name], async () => {
    const failed = new Set<SceneEntry<E, TransactionClient>>();
    for (const entry of active.filter((e) => e.item.required)) {
      const run = entry.item.tx;
      if (run) await runInSceneTxStage(labelOf(entry), () => run(event, tx, meta));
    }
    for (const entry of active.filter((e) => !e.item.required)) {
      const run = entry.item.tx;
      if (!run) continue;
      try {
        await runInSavepoint(tx, (savepoint) => runInSceneTxStage(labelOf(entry), () => run(event, savepoint as TransactionClient, meta)));
      } catch (error) {
        failed.add(entry);
        console.error(`[scenes] optional item failed: ${labelOf(entry)}`, error);
      }
    }
    for (const entry of active) {
      const run = entry.item.afterCommit;
      if (run && !failed.has(entry)) queueAfterCommit({ label: labelOf(entry), run: () => run(event, meta) });
    }
  });
}
