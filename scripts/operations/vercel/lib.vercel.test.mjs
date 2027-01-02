// scripts/operations/vercel/lib.vercel.test.mjs — pnpm test scripts/operations/vercel
// Vercel の口の env の決まり(D462): 方針と許可は守りだけが見る(前半は前提まで)・env-add の本番は .env.production にも同じ値・デプロイの前の揃え
// (syncProductionEnv)は Vercel の本番に無い名だけを足す。本物の vercel は呼ばない(偽の vercel を PATH の先頭に置く・run を差し替える)

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { ACTIONS, executeVercel, planOf, prepareVercel, readVercelProductionNames, syncProductionEnv, vercelEnvNames, vercelLinkFiles } from "./lib.vercel.mjs";

/** 一時のチェックアウト(git の木 + リンク)と、呼ばれた引数と標準入力を記録する偽の vercel */
function checkout(t) {
  const root = mkdtempSync(path.join(tmpdir(), "vercel-co-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(path.join(root, ".vercel"));
  writeFileSync(path.join(root, ".vercel", "project.json"), "{}\n");
  const bin = path.join(root, ".bin");
  mkdirSync(bin);
  const log = path.join(bin, "calls.log");
  writeFileSync(path.join(bin, "vercel"), `#!/bin/sh\necho "$@ <$(cat 2>/dev/null)>" >> "${log}"\nexit 0\n`);
  chmodSync(path.join(bin, "vercel"), 0o755);
  return { root, log, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } };
}

test("前半は本番でも方針と許可を読まない(確かめは守り guardDeploy の 1 か所): 本番も許可なしで準備ができ、前提(CLI・ログイン・リンク)が無ければ守りの前に 3", async (t) => {
  const { root, env } = checkout(t);
  const quiet = () => {};
  for (const environment of ["development", "preview", "production"]) {
    const r = await prepareVercel("env-add", ["FOO", environment], { cwd: root, print: quiet, stdin: () => "v\n", env });
    assert.equal(r.prepared?.production, environment === "production", environment);
  }
  const rm = await prepareVercel("env-rm", ["FOO", "production"], { cwd: root, print: quiet, env });
  assert.ok(rm.prepared, "env-rm の本番も前半は方針を見ない");
  const lines = [];
  const noCli = await prepareVercel("env-add", ["FOO", "production"], { cwd: root, print: (l) => lines.push(l), stdin: () => "v\n", env: { ...env, PATH: "/nonexistent" } });
  assert.equal(noCli.code, 3);
  assert.match(lines[0], /vercel CLI がありません/);
  rmSync(path.join(root, ".vercel"), { recursive: true });
  assert.equal((await prepareVercel("env-rm", ["FOO", "preview"], { cwd: root, print: quiet, env })).code, 3, "リンクが無ければ 3");
});

test("env-add の本番: vercel に足せた後、.env.production の同じ名の行を同じ値で置き換える(無い名は末尾に)。development は .env.production に触らない", (t) => {
  const { root, log, env } = checkout(t);
  writeFileSync(path.join(root, ".env.production"), "# c\nAPP_ENV=production\nFOO=old\n");
  const quiet = () => {};
  const add = (name, environment, value) =>
    executeVercel({ action: "env-add", spec: ACTIONS["env-add"], plan: planOf("env-add", [name, environment]), root, values: new Map([[name, value]]), production: environment === "production" }, { print: quiet, env });
  assert.equal(add("FOO", "production", "new value"), 0);
  assert.equal(add("BAR", "production", "b"), 0);
  assert.equal(add("DEV_ONLY", "development", "d"), 0);
  assert.equal(readFileSync(path.join(root, ".env.production"), "utf8"), '# c\nAPP_ENV=production\nFOO="new value"\nBAR=b\n');
  assert.match(readFileSync(log, "utf8"), /env add FOO production <new value>/);
});

test("env-add の名前 2 つ以上: 中身は NAME=値 の行で名前と同じ組。欠け・空・余分・重なりは vercel を呼ばずに断る。名前ごとに env add(値は標準入力)、本番は足せた名前ごとに .env.production、途中の失敗は止める", async (t) => {
  const { root, log, env } = checkout(t);
  writeFileSync(path.join(root, ".env.production"), "APP_ENV=production\n");
  const quiet = () => {};
  const prepare = (args, input) => prepareVercel("env-add", args, { cwd: root, print: quiet, stdin: () => input, env });
  const ok = await prepare(["ID", "SECRET", "production"], "ID=abc\nSECRET=s3 cret\n");
  assert.ok(ok.prepared);
  assert.deepEqual([...ok.prepared.values], [["ID", "abc"], ["SECRET", "s3 cret"]]);
  for (const [args, input] of [
    [["ID", "SECRET", "production"], "ID=abc\n"],
    [["ID", "SECRET", "production"], "ID=abc\nSECRET=\n"],
    [["ID", "SECRET", "production"], "ID=abc\nSECRET=x\nOTHER=y\n"],
    [["ID", "SECRET", "production"], "raw value"],
  ]) {
    const lines = [];
    const r = await prepareVercel("env-add", args, { cwd: root, print: (l) => lines.push(l), stdin: () => input, env });
    assert.equal(r.code, 1, input);
    assert.doesNotMatch(lines.join("\n"), /abc|s3 cret/, "断りの行に値を出さない");
  }
  assert.equal(planOf("env-add", ["ID", "ID", "production"]), null, "重なる名前は使い方の誤り");
  assert.equal(planOf("env-add", ["production"]), null);
  assert.equal(executeVercel(ok.prepared, { print: quiet, env }), 0);
  assert.match(readFileSync(log, "utf8"), /env add ID production <abc>\nenv add SECRET production <s3 cret>/);
  assert.equal(readFileSync(path.join(root, ".env.production"), "utf8"), 'APP_ENV=production\nID=abc\nSECRET="s3 cret"\n');

  writeFileSync(path.join(root, ".bin", "vercel"), `#!/bin/sh\ncase "$3" in B) exit 1;; esac\necho "$@ <$(cat 2>/dev/null)>" >> "${log}"\nexit 0\n`);
  const two = await prepare(["A", "B", "C", "production"], "A=1\nB=2\nC=3\n");
  const lines = [];
  assert.equal(executeVercel(two.prepared, { print: (l) => lines.push(l), env }), 5);
  assert.match(lines.join("\n"), /足せた名前: A\(残りは足していない\)/);
  assert.doesNotMatch(readFileSync(log, "utf8"), /env add C production/, "失敗の後は呼ばない");
  assert.doesNotMatch(readFileSync(path.join(root, ".env.production"), "utf8"), /^B=|^C=/m);
});

test("syncProductionEnv: .env.production の空でない鍵のうち Vercel の本番に無い名だけを足す(VERCEL_ は除く)。足すのに失敗したら ok: false", (t) => {
  const { root } = checkout(t);
  writeFileSync(path.join(root, ".env.production"), "APP_ENV=production\nON_VERCEL=1\nMISSING=secret value\nEMPTY=\nVERCEL_URL=x\n");
  const table = "Vercel CLI 39.1.0\n> Environment Variables found for t/p\n\n name        value      environments   created\n APP_ENV     Encrypted  Production     2d ago\n ON_VERCEL   Encrypted  Production     2d ago\n";
  const calls = [];
  const run = (fail) => (argv, opts = {}) => {
    calls.push([argv.join(" "), opts.input]);
    if (argv[1] === "ls") return { status: 0, stdout: table, stderr: "" };
    return { status: fail ? 1 : 0 };
  };
  const quiet = () => {};
  assert.deepEqual(syncProductionEnv({ root, run: run(false), print: quiet }), { ok: true, added: ["MISSING"] });
  assert.deepEqual(calls.slice(1), [["env add MISSING production", "secret value"]], "値は標準入力で渡す");
  assert.equal(syncProductionEnv({ root, run: run(true), print: quiet }).ok, false);
  assert.equal(syncProductionEnv({ root, run: () => ({ status: 1 }), print: quiet }).ok, false, "名前が読めなければ止める");
  assert.deepEqual([...vercelEnvNames(table)].sort(), ["APP_ENV", "ON_VERCEL"]);
  // notSent が理由を返した名は送らず、理由だけ出す(値は出さない)。Vercel にある名には聞かない
  calls.length = 0;
  const lines = [];
  const asked = [];
  const notSent = (name) => (asked.push(name), "手元の URL");
  assert.deepEqual(syncProductionEnv({ root, run: run(false), print: (l) => lines.push(l), notSent }), { ok: true, added: [] });
  assert.deepEqual([calls.length, asked, lines], [1, ["MISSING"], ["env の揃え: MISSING は送りません(手元の URL)"]]);
  rmSync(path.join(root, ".env.production"));
  assert.deepEqual(syncProductionEnv({ root, run: run(false), print: quiet }), { ok: true, added: [] });
});

test("readVercelProductionNames: 名前の集合か、読めない理由 1 行(CLI なし・env ls の失敗か時間切れ・リンクなし)。呼ぶのは env ls production だけ", (t) => {
  const { root } = checkout(t);
  const table = " name        value      environments   created\n CRON_SECRET Encrypted  Production     2d ago\n";
  const calls = [];
  const ok = readVercelProductionNames({ root, run: (argv, opts) => (calls.push([argv.join(" "), opts?.timeout]), { status: 0, stdout: table, stderr: "" }) });
  assert.deepEqual("names" in ok ? [...ok.names] : ok, ["CRON_SECRET"]);
  assert.deepEqual(calls, [["env ls production", 30_000]], "時間切れの上限つきで 1 回だけ");
  const noCli = readVercelProductionNames({ root, run: () => ({ status: null, error: Object.assign(new Error("spawn vercel ENOENT"), { code: "ENOENT" }) }) });
  assert.match("unread" in noCli ? noCli.unread : "", /vercel CLI がありません/);
  const failed = readVercelProductionNames({ root, run: () => ({ status: 1, stdout: "", stderr: "Error: not logged in" }) });
  assert.match("unread" in failed ? failed.unread : "", /未ログインかネット無し/);
  const timedOut = readVercelProductionNames({ root, run: () => ({ status: null, error: Object.assign(new Error("spawnSync vercel ETIMEDOUT"), { code: "ETIMEDOUT" }) }) });
  assert.match("unread" in timedOut ? timedOut.unread : "", /未ログインかネット無し/);
  rmSync(path.join(root, ".vercel"), { recursive: true });
  let called = false;
  const unlinked = readVercelProductionNames({ root, run: () => ((called = true), { status: 0, stdout: table }) });
  assert.match("unread" in unlinked ? unlinked.unread : "", /リンクしていない/);
  assert.equal(called, false, "リンクが無ければ vercel を呼ばない");
});

test("リンク: .vercel/project.json か .vercel/repo.json のどちらかでつながる(どちらも無い = 前提の欠け)", async (t) => {
  const { root, env } = checkout(t);
  assert.deepEqual(vercelLinkFiles(root), [path.join(".vercel", "project.json")]);
  rmSync(path.join(root, ".vercel", "project.json"));
  writeFileSync(path.join(root, ".vercel", "repo.json"), '{"orgId":"team_x","remoteName":"origin","projects":[{"id":"prj_x","name":"site","directory":"."}]}\n');
  assert.deepEqual(vercelLinkFiles(root), [path.join(".vercel", "repo.json")]);
  const quiet = () => {};
  const linked = await prepareVercel("env-ls", [], { cwd: root, print: quiet, env });
  assert.ok(linked.prepared, "repo.json だけでもリンクしている");
  rmSync(path.join(root, ".vercel", "repo.json"));
  assert.deepEqual(vercelLinkFiles(root), []);
  const lines = [];
  const unlinked = await prepareVercel("env-ls", [], { cwd: root, print: (l) => lines.push(l), env });
  assert.equal(unlinked.prepared, undefined);
  assert.match(lines.join("\n"), /リンクしていません/);
});
