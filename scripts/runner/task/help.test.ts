// scripts/runner/task/help.test.ts — pnpm task の --help(一時の木だけを読む。タスクも env も読まない)。実行: pnpm test scripts/runner/task/help.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { taskHelp } from "./help";

test("taskHelp: 名前のタスクの先頭のコメント(定期・ドメイン・移行)、無ければランナーの物。-- の後ろの引数はタスクの物", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "task-help-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // 読み込めば落ちる本体: 先頭のコメントだけを読むことを確かめる
  const files = {
    "src/app/api/cron/sweep/task.ts": "// 掃除の定期タスク\nthrow new Error('loaded');\n",
    "src/domains/core/wallet/scripts/tasks/lots-init.ts": "/** 残高の初期化\n *  --all で全部 */\nthrow new Error('loaded');\n",
    "src/domains/shop/scripts/migrations/fill.ts": "// 一度きりの移行\nthrow new Error('loaded');\n",
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  assert.match(taskHelp(["sweep", "--help"], root) ?? "", /^pnpm task sweep .*\n\n掃除の定期タスク$/);
  assert.match(taskHelp(["wallet:lots-init", "--", "--help"], root) ?? "", /残高の初期化\n.*--all で全部$/);
  assert.match(taskHelp(["--", "shop:fill", "--dry-run", "-h"], root) ?? "", /一度きりの移行$/);
  for (const argv of [["--help"], ["-h"], ["--", "--help"], ["nope", "--help"], ["--due", "--help"]]) assert.match(taskHelp(argv, root) ?? "", /運用タスクを CLI から実行するための統合ランナー/);
  for (const argv of [[], ["sweep"], ["--list"], ["--due"], ["wallet:lots-init", "--", "--all"], ["wallet:lots-init", "--", "--note", "--help"]]) assert.equal(taskHelp(argv, root), null, argv.join(" "));
});

test("run.ts は ./help を最初に読む(env ファイルより先)", () => {
  const imports = [...readFileSync(path.join(import.meta.dirname, "run.ts"), "utf8").matchAll(/^import .*?"([^"]+)";$/gm)].map((m) => m[1]);
  assert.deepEqual(imports.slice(0, 2), ["./help", "./env"]);
});
