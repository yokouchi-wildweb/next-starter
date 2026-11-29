// scripts/runner/machine.mjs
// 機械の資源の読み方(1 つ): 容器のメモリの上限(cgroup)と、使ってよいメモリ。読み手 = ビルドの分身の数(next.config.core.ts の
// localBuildWorkers、D371)とテストの段の重ねる数(./test/run.mjs の testConcurrency、D372)。素の node で読む(書かない)

import fs from "node:fs";
import os from "node:os";

/** cgroup の上限のファイル(v2 の memory.max、v1 の memory.limit_in_bytes) */
const CGROUP_LIMIT_FILES = ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"];

/**
 * 容器のメモリの上限(バイト)。無い・上限なし("max")= null
 * @returns {number | null}
 */
export function containerMemoryLimit() {
  for (const file of CGROUP_LIMIT_FILES) {
    try {
      const value = Number(fs.readFileSync(file, "utf8").trim());
      if (Number.isFinite(value) && value > 0) return value;
    } catch {
      // 無い(cgroup の無い環境・別の版)
    }
  }
  return null;
}

/**
 * 使ってよいメモリ(バイト): 容器の上限が機械のメモリより小さければそちら
 * @param {number} [totalmem]
 * @param {number | null} [limit]
 * @returns {number}
 */
export function usableMemory(totalmem = os.totalmem(), limit = containerMemoryLimit()) {
  return limit !== null && limit < totalmem ? limit : totalmem;
}
