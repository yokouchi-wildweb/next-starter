// scripts/operations/setup/envFile.test.mjs — pnpm test scripts/operations/setup
// env のファイルの書き手(lib.envFile.mjs、pnpm ops vercel env-add の本番と 1 つ)と pnpm ops setup env-production の前半・後半:
// 値は読み手 parseEnvFile で同じに戻る・置き換え / 末尾・断る形(何も書かない)・値を報告に出さない・守りは前半の後、書く前

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { parseEnvFile } from "../../workflow/backend-selection/lib.mjs";
import { ENV_PRODUCTION, envValueText, executeEnvProduction, parseEnvProductionArgs, prepareEnvProduction, writeEnvValue } from "./lib.envFile.mjs";

const tempRoot = (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "env-file-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
};

test("envValueText・writeEnvValue: 読み手 parseEnvFile で同じ値に戻る(空白・# ・引用符)。ファイルが無ければ作る。置き換えたかを返す", (t) => {
  const file = path.join(tempRoot(t), ".env.production");
  const values = { A: "plain", B: "with space", C: "a#b", D: 'say "hi"', E: "x=y" };
  for (const [k, v] of Object.entries(values)) assert.equal(writeEnvValue(file, k, v), false, k);
  assert.equal(writeEnvValue(file, "A", "again"), true);
  const back = parseEnvFile(readFileSync(file, "utf8"));
  for (const [k, v] of Object.entries({ ...values, A: "again" })) assert.equal(back.get(k), v, k);
  assert.equal(envValueText("a\nb"), '"a\\nb"');
});

test("parseEnvProductionArgs: 名前 1 つ以上(英大文字・数字・_、重ならない)と --value-file。--confirm= は守りの旗なので読み飛ばす。ほかは使い方の誤り", () => {
  assert.deepEqual(parseEnvProductionArgs(["DATABASE_URL"]), { names: ["DATABASE_URL"], valueFile: null });
  assert.deepEqual(parseEnvProductionArgs(["KEY", "--value-file=v.txt", "--confirm=production"]), { names: ["KEY"], valueFile: "v.txt" });
  assert.deepEqual(parseEnvProductionArgs(["A", "B"]), { names: ["A", "B"], valueFile: null });
  for (const bad of [[], ["a_lower"], ["1KEY"], ["A", "A"], ["A", "--value-file="], ["A", "--other"], ["A", "value"]]) assert.equal(parseEnvProductionArgs(bad), null, bad.join(" "));
});

test("env-production の名前 2 つ以上: 中身は NAME=値 の行で名前と同じ組、全部を書き名前ごとに 1 行。欠け・空・余分は何も書かず値を出さない", (t) => {
  const root = tempRoot(t);
  const file = path.join(root, ENV_PRODUCTION);
  writeFileSync(file, "APP_ENV=production\nGOOGLE_ID=old\n");
  const r = prepareEnvProduction(["GOOGLE_ID", "GOOGLE_SECRET"], { root, stdin: () => "GOOGLE_ID=new-id\nGOOGLE_SECRET='s3 cret'\n" });
  assert.ok(r.prepared);
  const lines = executeEnvProduction(r.prepared);
  assert.equal(readFileSync(file, "utf8"), 'APP_ENV=production\nGOOGLE_ID=new-id\nGOOGLE_SECRET="s3 cret"\n');
  assert.match(lines, /^env-production: GOOGLE_ID を \.env\.production で置き換えました/m);
  assert.match(lines, /^env-production: GOOGLE_SECRET を \.env\.production に足しました/m);
  assert.doesNotMatch(lines, /new-id|s3 cret/);
  for (const input of ["GOOGLE_ID=x\n", "GOOGLE_ID=x\nGOOGLE_SECRET=\n", "GOOGLE_ID=x\nGOOGLE_SECRET=y\nOTHER=z\n"]) {
    const refused = prepareEnvProduction(["GOOGLE_ID", "GOOGLE_SECRET"], { root, stdin: () => input });
    assert.equal(refused.code, 1, input);
    assert.doesNotMatch(refused.line, /=x|=y|=z/);
  }
});

test("env-production: 同じ名の行を置き換え、無ければ末尾。報告は名前だけで値を出さない", (t) => {
  const root = tempRoot(t);
  const file = path.join(root, ENV_PRODUCTION);
  writeFileSync(file, "# c\nAPP_ENV=production\nexport DATABASE_URL=old\n");
  const a = prepareEnvProduction(["DATABASE_URL"], { root, stdin: () => "postgres://s3cret\n" });
  assert.ok(a.prepared);
  const lineA = executeEnvProduction(a.prepared);
  const b = prepareEnvProduction(["NEW_KEY", "--value-file=v.txt"], { root, stdin: () => null, cwd: root });
  assert.equal(b.code, 1, "--value-file が無ければ断る");
  writeFileSync(path.join(root, "v.txt"), "with space\n");
  const c = prepareEnvProduction(["NEW_KEY", "--value-file=v.txt"], { root, cwd: root });
  const lineC = executeEnvProduction(c.prepared);
  assert.equal(readFileSync(file, "utf8"), '# c\nAPP_ENV=production\nDATABASE_URL=postgres://s3cret\nNEW_KEY="with space"\n');
  assert.match(lineA, /DATABASE_URL を \.env\.production で置き換えました/);
  assert.match(lineC, /NEW_KEY を \.env\.production に足しました/);
  for (const line of [lineA, lineC]) assert.doesNotMatch(line, /s3cret|with space/);
});

test("env-production の前半は断る時に何も書かない: ファイルなし・値なし・2 行の値・使い方の誤り(値は断りの行にも出さない)", (t) => {
  const root = tempRoot(t);
  assert.match(prepareEnvProduction(["KEY"], { root, stdin: () => "v" }).line, /pnpm ops setup env \.env\.production/);
  const file = path.join(root, ENV_PRODUCTION);
  writeFileSync(file, "APP_ENV=production\n");
  const refusals = [
    prepareEnvProduction(["KEY"], { root, stdin: () => null }),
    prepareEnvProduction(["KEY"], { root, stdin: () => "\n" }),
    prepareEnvProduction(["KEY"], { root, stdin: () => "line1\nline2-s3cret" }),
    prepareEnvProduction(["key"], { root, stdin: () => "v" }),
  ];
  for (const r of refusals) {
    assert.equal(r.code, 1);
    assert.doesNotMatch(r.line, /s3cret/);
  }
  assert.equal(readFileSync(file, "utf8"), "APP_ENV=production\n");
});

test("env-production.ts の順: 前半(断る時は許可を使わない)→ guardDeploy(種類 env_production)→ 書く", () => {
  // 頭のコメントも同じ名を書くので、本体(function main から)だけを見る
  const whole = readFileSync(path.join(import.meta.dirname, "env-production.ts"), "utf8");
  const src = whole.slice(whole.indexOf("function main"));
  const at = (re) => src.search(re);
  assert.ok(at(/prepareEnvProduction\(/) >= 0 && at(/prepareEnvProduction\(/) < at(/guardDeploy\(/), "前半が守りより先");
  assert.match(src, /guardDeploy\("[^"]+", true, "env_production"\)/);
  assert.ok(at(/guardDeploy\(/) < at(/executeEnvProduction\(/), "書くのは守りの後");
});
