// eslint-rules/git-ignore.mjs
//
// Git が無視する物を lint の除外にする設定の項目(eslint.config.core.mjs が読む)。.gitignore が木に無い時は何も足さない:
// pnpm live は HEAD を git archive で書き出して Vercel の CLI で送り、CLI は既定で .gitignore を送らない
// (D384。ビルドの前の検査 structure/eslint が読めずに落ちた)。送った木は git の中身だけなので、外す物がそもそも無い。

import { existsSync } from "node:fs";

import { includeIgnoreFile } from "@eslint/compat";

/**
 * .gitignore の除外の項目(無ければ空)
 * @param {string} gitignorePath .gitignore の絶対パス
 * @returns {import("eslint").Linter.Config[]}
 */
export function gitIgnoreEntries(gitignorePath) {
  return existsSync(gitignorePath) ? [includeIgnoreFile(gitignorePath, ".gitignore")] : [];
}
