// .claude/skills/flux/tipTools.test.mjs — SKILL.md の TIP TOOLS: 手順が名指す `node $TIP/<entry>` の道具が、取り出す範囲(scripts と src/lib)の中だけを
// 相対の import で読むこと。範囲の外を読む道具は /flux の取り出しで ERR_MODULE_NOT_FOUND になる(写しの試しの所見 8)。
// 実行: pnpm test .claude/skills/flux/tipTools.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
/** git archive <tip> scripts src/lib が取り出す範囲 */
const EXTRACTED = ["scripts/", "src/lib/"];
const CODE = /\.(mjs|js|cjs|mts|ts)$/;

/** SKILL.md が名指す `node $TIP/<entry>` の entry(重なりは 1 つ。書き方の見本 `node $TIP/<entry>` の <…> は道具でないので数えない) */
function tipEntries() {
  const text = readFileSync(join(HERE, "SKILL.md"), "utf8");
  return [...new Set([...text.matchAll(/node \$TIP\/([^\s`<][^\s`]*)/g)].map((m) => m[1]))];
}

/** 字面の相対の import / export from / import() の指定(コメントの中は数えない) */
function relativeSpecifiers(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const found = [];
  for (const m of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)["'](\.{1,2}\/[^"']+)["']/gm)) found.push(m[1]);
  return found;
}

/** entry から相対の import を辿った閉包。範囲の外・無いファイルを問題として返す */
function closure(entry) {
  const seen = new Set();
  const problems = [];
  const walk = (abs) => {
    if (seen.has(abs)) return;
    seen.add(abs);
    for (const spec of relativeSpecifiers(readFileSync(abs, "utf8"))) {
      const target = resolve(dirname(abs), spec);
      const rel = relative(ROOT, target);
      if (!EXTRACTED.some((prefix) => rel.startsWith(prefix))) problems.push(`${relative(ROOT, abs)} → ${rel}(取り出す範囲の外)`);
      else if (!existsSync(target)) problems.push(`${relative(ROOT, abs)} → ${rel}(無い)`);
      else if (CODE.test(target)) walk(target);
    }
  };
  walk(join(ROOT, entry));
  return { files: seen.size, problems };
}

test("TIP TOOLS の entry を SKILL.md から読める(手順の道具が名指されている)", () => {
  const entries = tipEntries();
  assert.ok(entries.includes("scripts/workflow/notices/ledger.mjs"), `ledger が無い: ${entries.join(", ")}`);
  for (const entry of entries) assert.ok(EXTRACTED.some((prefix) => entry.startsWith(prefix)), `${entry}: 取り出す範囲の外の entry`);
});

test("TIP TOOLS のどの entry も在り、相対の import は scripts と src/lib の中だけ", () => {
  for (const entry of tipEntries()) {
    assert.ok(existsSync(join(ROOT, entry)), `${entry}: 無い`);
    const { problems } = closure(entry);
    assert.deepEqual(problems, [], `${entry}: ${problems.join(" / ")}`);
  }
});
