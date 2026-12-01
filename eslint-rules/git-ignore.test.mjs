// eslint-rules/git-ignore.test.mjs
// lint の除外の項目 gitIgnoreEntries(git-ignore.mjs): .gitignore があれば Git の無視を除外にし、無ければ何も足さない
// (pnpm live の送り先の木には .gitignore が無い、D384)。
// 実行: pnpm test eslint-rules/git-ignore.test.mjs
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { gitIgnoreEntries } from "./git-ignore.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "git-ignore-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test(".gitignore が無い木では何も足さず、投げない", () => {
  assert.deepEqual(gitIgnoreEntries(path.join(dir, ".gitignore")), []);
});

test(".gitignore があれば、その行を lint の除外にする", () => {
  const file = path.join(dir, ".gitignore");
  writeFileSync(file, "/.flux/\nnode_modules\n");
  const entries = gitIgnoreEntries(file);
  assert.equal(entries.length, 1);
  assert.ok(entries[0].ignores.some((pattern) => pattern.includes(".flux")), JSON.stringify(entries[0].ignores));
});
