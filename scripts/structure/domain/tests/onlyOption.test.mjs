// pnpm generate domain の生成カテゴリ（entity.json の generate で決まるもの）と `--only <category>` の回帰テスト。
// 実行: pnpm test scripts/structure/domain/tests/onlyOption.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { argsProblem, parseOnlyOption } from "../cli/args.mjs";
import { COLLECTION_CHILD_CATEGORIES, GENERATE_CATEGORIES, generateTargets, narrowGenerateTargets } from "../spec/categories.mjs";

test("parseOnlyOption: --only の値をドメイン名と取り違えないよう取り除く", () => {
  assert.deepEqual(parseOnlyOption(["--generate", "--only", "registry", "Sample", "--yes"]), {
    only: ["registry"],
    rest: ["--generate", "Sample", "--yes"],
  });
  assert.deepEqual(parseOnlyOption(["--generate", "--all", "--only=registry,hooks"]), {
    only: ["registry", "hooks"],
    rest: ["--generate", "--all"],
  });
  assert.deepEqual(parseOnlyOption(["--generate", "Sample"]), { only: null, rest: ["--generate", "Sample"] });
});

test("parseOnlyOption: 値なし・不明なカテゴリはエラー", () => {
  assert.throws(() => parseOnlyOption(["--generate", "--only"]), /カテゴリを指定/);
  assert.throws(() => parseOnlyOption(["--generate", "--only", "--yes"]), /カテゴリを指定/);
  assert.throws(() => parseOnlyOption(["--only", "registry,services"]), /不明なカテゴリ.*services/);
});

test("argsProblem: 知らない旗・2 つ目のドメイン名・--all とドメイン名の両方は誤り、今の書き方は全部通る", () => {
  for (const args of [["--generate", "--all"], ["--generate", "--all", "--dry-run", "-i"], ["--generate", "Sample", "--yes", "--interactive"], ["--delete", "Sample", "--remove-config"], ["--unmark"], ["--unmark", "Sample"]]) assert.equal(argsProblem(args), null, args.join(" "));
  assert.match(argsProblem(["--generate", "--all", "--help"]), /知らない引数です: --help/);
  assert.match(argsProblem(["--generate", "Sample", "Other"]), /ドメイン名は 1 つです: Sample Other/);
  assert.match(argsProblem(["--generate", "Sample", "--all"]), /--all とドメイン名/);
});

test("段階の入口 generateAll.mjs: 知らない引数は使い方を出して exit 2、何も書かない(空の一時フォルダで走らせる)", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "domain-args-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const args of [["--help"], ["--bogus"], ["Sample", "--dry-rum"], ["Sample", "Other"]]) {
    const r = spawnSync(process.execPath, [path.join(import.meta.dirname, "../generateAll.mjs"), ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 2, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /何も書いていません[\s\S]*使い方:/);
  }
  assert.deepEqual(fs.readdirSync(dir), []);
});

const onOf = (gen) => GENERATE_CATEGORIES.filter((c) => gen[c]);

test("generateTargets: generate 省略・true = 全カテゴリ、false = 何も無し、集まりの従属 = 従属のカテゴリだけ（false なら従属でも無し）", () => {
  assert.deepEqual(onOf(generateTargets({})), GENERATE_CATEGORIES);
  assert.deepEqual(onOf(generateTargets({ generate: true })), GENERATE_CATEGORIES);
  assert.deepEqual(onOf(generateTargets({ generate: false })), []);
  assert.deepEqual(onOf(generateTargets({}, { child: true })), GENERATE_CATEGORIES.filter((c) => COLLECTION_CHILD_CATEGORIES.includes(c)));
  assert.deepEqual(onOf(generateTargets({ generate: false }, { child: true })), []);
});

test("narrowGenerateTargets: 決まったカテゴリを広げず、true のカテゴリを絞り込むだけ", () => {
  const gen = Object.fromEntries(GENERATE_CATEGORIES.map((c) => [c, c !== "entities"]));
  const { gen: narrowed, skipped } = narrowGenerateTargets(gen, ["registry", "entities"]);
  assert.deepEqual(
    GENERATE_CATEGORIES.filter((c) => narrowed[c]),
    ["registry"],
  );
  assert.deepEqual(skipped, ["entities"]);
});

test("narrowGenerateTargets: only が null なら元のまま", () => {
  const gen = { registry: true, hooks: false };
  assert.deepEqual(narrowGenerateTargets(gen, null), { gen, skipped: [] });
});
