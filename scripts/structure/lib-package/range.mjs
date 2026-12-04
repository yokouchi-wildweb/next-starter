// scripts/structure/lib-package/range.mjs
//
// 出荷の範囲で検査する lib を絞る(D505)。段階 ship の watch で選ばれた時だけ run.mjs が env PHASE_RANGE を渡す
// (scripts/runner/phases/README.md)。範囲の読みは changed.mjs の changedFiles(watch の選びと同じ一覧)。
// 検査する lib = 範囲のファイルが中にある lib・その lib の上書き(src/config/lib)が範囲にある lib・それらを libs で読む lib(推移、
// closureOf)・peers の棚(src/components)が範囲にあればその棚を読む lib。lib の型検査が読むのは自分と宣言した libs / peers と
// 上書きだけなので、ほかの lib の答えは変わらない。
// 全部を見る(null): 名前で呼んだ・--all・範囲が決まらない・範囲が全体の答えを変える物(FULL)に当たる

import { LIB_DIR, PEER_DIRS } from "../../../src/lib/libPackage/index.mjs";
import { changedFiles, globToRegExp } from "../../runner/phases/changed.mjs";
import { closureOf, libConfigsOf } from "./standalone.mjs";

/** 範囲がこれに当たれば全部の lib の答えが変わりうる: 全体の設定・依存・この検査と lib の宣言の規則・lib の宣言そのもの */
export const FULL = [
  "tsconfig.json",
  "package.json",
  "pnpm-lock.yaml",
  "scripts/structure/lib-package/**",
  "eslint-rules/resolve-import.mjs",
  "scripts/runner/phases/**",
  "scripts/runner/preload/**",
  "src/lib/libPackage/**",
  "src/lib/*/package.json",
  "src/lib/*/tsconfig.json",
];

/**
 * @param {string} root
 * @param {string[]} declared 宣言した lib(形の問題の無い物も有る物も)
 * @returns {Set<string> | null} 検査する lib(null = 全部)
 */
export function libsInRange(root, declared, env = process.env) {
  const range = env.PHASE_RANGE;
  if (range === undefined) return null;
  const changes = changedFiles(root, range === "-" ? {} : { range });
  if (!changes.files) return null;
  const full = FULL.map(globToRegExp);
  if (changes.files.some((f) => full.some((re) => re.test(f)))) return null;
  const files = new Set(changes.files);
  const touched = new Set();
  for (const f of changes.files) {
    const m = f.match(new RegExp(`^${LIB_DIR}/([^/]+)/`));
    if (m) touched.add(m[1]);
  }
  // 上書き(src/config/lib)が範囲にある lib も触れた lib(読む側の型にも届きうる)
  for (const lib of declared) if (libConfigsOf(root, lib).some((c) => files.has(c.override))) touched.add(lib);
  const peerHit = (peer) => changes.files.some((f) => f.startsWith(`${PEER_DIRS[peer]}/`));
  const picked = new Set();
  for (const lib of declared) {
    if (touched.has(lib)) picked.add(lib);
    else {
      let closure;
      try {
        closure = closureOf(root, lib);
      } catch {
        picked.add(lib); // 宣言が読めない lib は見る(推測で外さない)
        continue;
      }
      if ([...closure.libs].some((x) => touched.has(x)) || [...closure.peers].some(peerHit)) picked.add(lib);
    }
  }
  return picked;
}

