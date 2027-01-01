// forge の契約テスト: 段の並び・止まり方・デプロイ先の検査・表の定義の hash の比較・引数。
// 実行: pnpm test scripts/structure/forge
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { copyByImports } from "../../../runner/test/lib.copyByImports.mjs";
import { parseForgeArgs } from "../run.mjs";
import { POST_TESTS, buildSteps, runSteps } from "../steps.mjs";
import { changedTables, snapshotTables } from "../tables.mjs";

const SILENT = { log: () => {}, error: () => {} };
const names = (steps) => steps.map((step) => step.name);
const tmpDirs = [];
after(() => tmpDirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

test("段の並び: 段階の forge:pre → 段階の生成(forge:pre・forge:post)→ 段階の forge:post → テスト → typecheck(・lint)→ 段階の deploy。cron は生成しない", () => {
  const steps = buildSteps();
  const order = names(steps);
  const at = (name) => order.indexOf(name);
  assert.deepEqual([...new Set(steps.map((step) => step.phase))], ["pre", "generate", "post", "deploy"]);
  assert.equal(order[0], "check --phase=forge:pre");
  assert.equal(order[1], "generate --phase=forge:pre,forge:post");
  assert.equal(order[2], "check --phase=forge:post");
  const screens = "test scripts/structure/routes/screens.test.mjs";
  assert.ok(at("check --phase=forge:post") < at(screens));
  assert.ok(at("test src/wiring/wiring.test.mjs") < at("typecheck"));
  assert.deepEqual(buildSteps().filter((step) => step.script === "test").map((step) => step.args), POST_TESTS);
  assert.ok(!order.some((name) => name.includes("cron")));
  assert.equal(order.at(-1), "check --phase=deploy");
  const withLint = names(buildSteps({ lint: true }));
  assert.equal(withLint.at(-2), "lint");
  assert.equal(withLint.at(-3), "typecheck");
});

test("デプロイ先の検査: 段階 deploy(vercel.json・vercel.plan は全部のリポに必須、無ければ cron が止まる)、落ちたら pnpm generate cron と vercel.plan の宣言を案内", () => {
  const check = buildSteps().at(-1);
  assert.equal(check.script, "check");
  assert.deepEqual(check.args, ["--phase=deploy"]);
  const errors = [];
  runSteps([check], { exec: () => false, io: { log: () => {}, error: (m) => errors.push(m) } });
  assert.match(errors.join("\n"), /デプロイ先の検査「check --phase=deploy」.*pnpm generate cron.*pnpm workflow repo-json set vercel\.plan <hobby\|pro>/);
});

test("止まり方: 落ちた段で止まり、後の段を回さない（事前検査で落ちれば生成の段は 1 つも回らない）", () => {
  const steps = buildSteps();
  const failPre = runSteps(steps, { exec: (step) => step.name !== "check --phase=forge:pre", io: SILENT });
  assert.equal(failPre.ok, false);
  assert.equal(failPre.failed.phase, "pre");
  assert.ok(!failPre.ran.includes("generate --phase=forge:pre,forge:post"));
  const failPost = runSteps(steps, { exec: (step) => step.name !== "test scripts/structure/routes/screens.test.mjs", io: SILENT });
  assert.equal(failPost.failed.name, "test scripts/structure/routes/screens.test.mjs");
  assert.ok(!failPost.ran.includes("typecheck"));
  assert.equal(runSteps(steps, { exec: () => true, io: SILENT }).ok, true);
});

test("表の定義の hash: 増えた・消えた・変わったファイルを出す", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "forge-test-"));
  tmpDirs.push(root);
  const table = (name) => `export const T = pgTable("${name}", {});\n`;
  const drizzle = (dir) => path.join(root, "src/domains", dir, "drizzle.ts");
  for (const dir of ["a/entities", "b/entities", "core/userProfile/entities/xProfile", "core/c/entities"]) {
    fs.mkdirSync(path.dirname(drizzle(dir)), { recursive: true });
    fs.writeFileSync(drizzle(dir), table(dir.replace(/\W/g, "_")));
  }
  // drizzle.ts でないファイルの表も見る。表の無いファイルは見ない
  const other = path.join(root, "src/domains/core/c/entities/read.ts");
  fs.writeFileSync(other, table("read"));
  fs.writeFileSync(path.join(root, "src/domains/core/c/entities/plain.ts"), "export const x = 1;\n");
  const before = snapshotTables(root);
  assert.equal(before.size, 5);
  assert.deepEqual(changedTables(before, snapshotTables(root)), []);
  fs.writeFileSync(drizzle("a/entities"), table("changed"));
  fs.writeFileSync(other, table("read2"));
  fs.rmSync(drizzle("b/entities"));
  fs.mkdirSync(path.dirname(drizzle("c/entities")), { recursive: true });
  fs.writeFileSync(drizzle("c/entities"), table("new"));
  assert.deepEqual(changedTables(before, snapshotTables(root)), ["src/domains/a/entities/drizzle.ts", "src/domains/b/entities/drizzle.ts", "src/domains/c/entities/drizzle.ts", "src/domains/core/c/entities/read.ts"]);
});

test("--help: 生成も検査も始めずに先頭のコメントを出して exit 0(一時の写しで、pnpm は呼ばれたら記録する偽物)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "forge-help-"));
  tmpDirs.push(dir);
  await copyByImports({ from: path.resolve(import.meta.dirname, "../../../.."), to: dir, entries: ["scripts/structure/forge/run.mjs"], data: [], nodeModules: true });
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "pnpm"), `#!/bin/sh\necho "$@" >> "${dir}/calls.log"\n`, { mode: 0o755 });
  for (const args of [["--help"], ["-h"], ["--", "--help"]]) {
    const r = spawnSync(process.execPath, [path.join(dir, "scripts/structure/forge/run.mjs"), ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^pnpm forge: [\s\S]*pnpm forge --lint/);
  }
  assert.equal(fs.existsSync(path.join(dir, "calls.log")), false);
});

test("引数: --lint だけ受け付ける", () => {
  assert.deepEqual(parseForgeArgs([]), { lint: false });
  assert.deepEqual(parseForgeArgs(["--", "--lint"]), { lint: true });
  assert.throws(() => parseForgeArgs(["--plan", "pro"]), /知らない引数/);
  assert.throws(() => parseForgeArgs(["sample"]), /知らない引数/);
});
