// scripts/runner/entries/entries.test.mjs — pnpm workflow / pnpm ops の入口(一時フォルダの fixture)。実行: pnpm test scripts/runner/entries/entries.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { listTargets, run } from "./run.mjs";

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), "entries-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const FILES = {
  "scripts/workflow/tool/go.mjs": 'import { x } from "./lib.mjs";\nconsole.log(x);\n',
  "scripts/workflow/tool/lib.mjs": "export const x = 1;\n",
  "scripts/workflow/tool/go.test.mjs": 'import "./go.mjs";\n',
  "scripts/workflow/tool/README.md": "# tool\n",
  "scripts/workflow/tool/new.ts": 'import { y } from "./lib";\nconsole.log(y);\n',
  "scripts/workflow/tool/lib.ts": "export const y = 1;\n",
  "scripts/workflow/mine/hello.mjs": "console.log('hi');\n",
  "scripts/workflow/mine/hello.test.mjs": 'import "./hello.mjs";\n',
  "scripts/workflow/empty/README.md": "# empty\n",
  "scripts/operations/db/inspect.ts": 'import { p } from "./clear/plan";\n',
  "scripts/operations/db/clear.ts": 'import("./clear/plan");\n',
  "scripts/operations/db/clear/plan.ts": "export const p = 1;\n",
  "scripts/operations/db/clear/plan.test.ts": 'import "./plan";\n',
  "scripts/workflow/gated/phase.json": '{ "check": "check.mjs", "generate": "build.ts", "phases": ["ship"] }\n',
  "scripts/workflow/gated/check.mjs": "console.log('gate');\n",
  "scripts/workflow/gated/build.ts": "console.log('gate');\n",
  "scripts/workflow/gated/report.mjs": "console.log('report');\n",
};

test("一覧: 対象はフォルダ名順(fork が足したフォルダも)、動作は直下のスクリプトから *.test.*・lib.*・phase.json が名指す段階の入口・下のフォルダの中を除いた物", () => {
  const root = fixture(FILES);
  assert.deepEqual(listTargets(join(root, "scripts/workflow")).map((t) => [t.name, t.actions.map((a) => a.name)]), [["empty", []], ["gated", ["report"]], ["mine", ["hello"]], ["tool", ["go", "new"]]]);
  assert.deepEqual(listTargets(join(root, "scripts/operations")).map((t) => [t.name, t.actions.map((a) => a.name)]), [["db", ["clear", "inspect"]]]);
});

test("入口: 省けば一覧(exit 0)、.mjs は node・.ts は tsx + server-only の下駄で残りの引数をそのまま渡し、動作の終了コードを返す", () => {
  const root = fixture(FILES);
  const logs = [];
  const calls = [];
  const opts = { repo: root, log: (m) => logs.push(m), spawn: (cmd, args, repo) => (calls.push({ cmd, args, repo }), 3) };
  assert.equal(run(["workflow"], opts), 0);
  assert.match(logs.at(-1), /usage: pnpm workflow <対象> <動作>[\s\S]*tool: go new/);
  assert.equal(run(["operations"], opts), 0);
  assert.match(logs.at(-1), /usage: pnpm ops <対象> <動作>[\s\S]*db: clear inspect/);
  assert.equal(run(["operations", "db"], opts), 0);
  assert.match(logs.at(-1), /usage: pnpm ops db <動作>/);
  assert.equal(run(["workflow", "tool", "go", "--x", "a b"], opts), 3);
  assert.deepEqual(calls.at(-1), { cmd: process.execPath, args: [join(root, "scripts/workflow/tool/go.mjs"), "--x", "a b"], repo: root });
  assert.equal(run(["operations", "--", "db", "inspect", "tables"], opts), 3);
  assert.deepEqual(calls.at(-1), { cmd: "npx", args: ["tsx", "--import", "./scripts/runner/preload/serverOnly.mjs", join(root, "scripts/operations/db/inspect.ts"), "tables"], repo: root });
});

test("--help: 動作を起動せず、そのファイルの先頭のコメントを出す(exit 0)。後ろの -- の先(走らせる命令・打つ文)はそのまま渡す", () => {
  const root = fixture({ ...FILES, "scripts/operations/storage/setup-cors.ts": "// バケットの CORS を書く\n//   pnpm ops storage setup-cors <origin>...\nimport x from 'x';\n", "scripts/workflow/tool/block.mjs": "#!/usr/bin/env node\n/**\n * 塊の使い方\n *   二行目\n */\n" });
  const logs = [];
  const calls = [];
  const opts = { repo: root, log: (m) => logs.push(m), spawn: (cmd, args) => (calls.push(args), 3) };
  for (const rest of [["--help"], ["-h"], ["https://a.example", "--help"], ["--", "--help"], ["--help", "--", "x"]]) {
    assert.equal(run(["operations", "storage", "setup-cors", ...rest], opts), 0, rest.join(" "));
    assert.equal(logs.at(-1), "バケットの CORS を書く\n  pnpm ops storage setup-cors <origin>...");
  }
  assert.equal(run(["workflow", "tool", "block", "-h"], opts), 0);
  assert.equal(logs.at(-1), "塊の使い方\n  二行目");
  assert.equal(run(["workflow", "tool", "go", "--help"], opts), 0);
  assert.match(logs.at(-1), /go\.mjs: 先頭に使い方のコメントがありません/);
  assert.equal(run(["workflow", "--help"], opts), 0);
  assert.match(logs.at(-1), /usage: pnpm workflow <対象> <動作>/);
  assert.equal(run(["workflow", "tool", "--help"], opts), 0);
  assert.match(logs.at(-1), /usage: pnpm workflow tool <動作>/);
  assert.deepEqual(calls, []);
  assert.equal(run(["workflow", "tool", "block", "tab", "--", "claude", "--help"], opts), 3);
  assert.deepEqual(calls.at(-1).slice(1), ["tab", "--", "claude", "--help"]);
});

test("入口: 知らない種類・対象・動作・部品(lib・テスト・下のフォルダ)の名前は止める(exit 2、動作を起動しない)", () => {
  const root = fixture(FILES);
  const logs = [];
  let spawned = 0;
  const opts = { repo: root, log: (m) => logs.push(m), spawn: () => (spawned++, 0) };
  assert.equal(run([], opts), 2);
  assert.equal(run(["structure"], opts), 2);
  assert.match(logs.at(-1), /種類 structure は知らない/);
  assert.equal(run(["workflow", "nope"], opts), 2);
  assert.match(logs.at(-1), /workflow: 対象 nope が無い/);
  assert.equal(run(["workflow", "tool", "lib"], opts), 2);
  assert.match(logs.at(-1), /動作 lib が無い(.*go, new)/);
  assert.equal(run(["workflow", "tool", "go.test"], opts), 2);
  assert.equal(run(["operations", "db", "plan"], opts), 2);
  assert.match(logs.at(-1), /ops: db に動作 plan が無い/);
  assert.equal(spawned, 0);
});
