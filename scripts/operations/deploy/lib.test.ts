// scripts/operations/deploy/lib.test.ts — pnpm test scripts/operations/deploy
// 本番のデプロイのセーフポイントの知らせ: reportSafePoint の分かれ方(判定は差し替える。止めない、D317。vercel は触らない)
// と、本番の公開 URL の判定 publicUrlState(Vercel の名前は差し替える)、上げる木の書き出し exportCommitTree(一時の git の repo で: HEAD の中身とリンクだけ、.env*・未追跡・未 commit は入らない)

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { exportCommitTree, notSentToVercel, publicUrlState, reportSafePoint } from "./lib";

test("exportCommitTree: HEAD の中身とリンク(.vercel/project.json)だけを書き出し、.env*・未追跡・未 commit の変更は入らない", () => {
  const repo = mkdtempSync(path.join(tmpdir(), "deploy-repo-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  let dir = "";
  try {
    git("init", "-q");
    git("config", "user.email", "t@example.test");
    git("config", "user.name", "t");
    writeFileSync(path.join(repo, ".gitignore"), ".env*\n!.env.example\n.vercel\n");
    writeFileSync(path.join(repo, ".env.example"), "A=\n");
    mkdirSync(path.join(repo, "src"));
    writeFileSync(path.join(repo, "src", "a.ts"), "export const a = 1;\n");
    git("add", "-A");
    git("commit", "-q", "-m", "init");
    writeFileSync(path.join(repo, ".env.production"), "SECRET=x\n");
    writeFileSync(path.join(repo, "untracked.txt"), "u\n");
    writeFileSync(path.join(repo, "src", "a.ts"), "export const a = 2;\n");
    mkdirSync(path.join(repo, ".vercel"));
    writeFileSync(path.join(repo, ".vercel", "project.json"), '{"projectId":"p"}');
    const tree = exportCommitTree(repo);
    dir = tree.dir;
    assert.equal(tree.commit, git("rev-parse", "--short", "HEAD").trim());
    assert.equal(readFileSync(path.join(dir, "src", "a.ts"), "utf8"), "export const a = 1;\n", "commit の中身(未 commit の変更は入らない)");
    assert.ok(existsSync(path.join(dir, ".env.example")), "追跡している .env.example は入る");
    assert.ok(!existsSync(path.join(dir, ".env.production")), ".env.production は入らない");
    assert.ok(!existsSync(path.join(dir, "untracked.txt")), "未追跡は入らない");
    assert.ok(!existsSync(path.join(dir, ".archive.tar")), "書き出しの tar は残らない");
    assert.equal(readFileSync(path.join(dir, ".vercel", "project.json"), "utf8"), '{"projectId":"p"}', "リンクだけ写す");
  } finally {
    rmSync(repo, { recursive: true, force: true });
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

test("exportCommitTree: リポジトリ単位のリンク(.vercel/repo.json だけ)も写す。両方あれば両方", () => {
  const repo = mkdtempSync(path.join(tmpdir(), "deploy-repo-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  const dirs: string[] = [];
  try {
    git("init", "-q");
    git("config", "user.email", "t@example.test");
    git("config", "user.name", "t");
    writeFileSync(path.join(repo, ".gitignore"), ".vercel\n");
    writeFileSync(path.join(repo, "a.txt"), "a\n");
    git("add", "-A");
    git("commit", "-q", "-m", "init");
    mkdirSync(path.join(repo, ".vercel"));
    const repoLink = '{"orgId":"team_x","remoteName":"origin","projects":[{"id":"prj_x","name":"site","directory":"."}]}';
    writeFileSync(path.join(repo, ".vercel", "repo.json"), repoLink);
    const onlyRepo = exportCommitTree(repo);
    dirs.push(onlyRepo.dir);
    assert.equal(readFileSync(path.join(onlyRepo.dir, ".vercel", "repo.json"), "utf8"), repoLink, "repo.json を木の根の .vercel に写す");
    assert.ok(!existsSync(path.join(onlyRepo.dir, ".vercel", "project.json")), "無い project.json は作らない");
    writeFileSync(path.join(repo, ".vercel", "project.json"), '{"projectId":"p"}');
    const both = exportCommitTree(repo);
    dirs.push(both.dir);
    assert.ok(existsSync(path.join(both.dir, ".vercel", "project.json")) && existsSync(path.join(both.dir, ".vercel", "repo.json")));
  } finally {
    rmSync(repo, { recursive: true, force: true });
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
});

function harness(position: { ok: boolean; line: string; message: string }) {
  const calls = { position: 0, logs: [] as string[] };
  const deps = {
    position: () => {
      calls.position += 1;
      return position;
    },
    log: (s: string) => calls.logs.push(s),
  };
  return { calls, deps };
}

test("reportSafePoint: プレビューは見ない、上なら ✓、外なら ℹ の 1 行で止めない(D317)", () => {
  const off = { ok: false, line: "before safe/next-starter/20261110-1", message: "HEAD abc はセーフポイントではありません" };

  const preview = harness(off);
  reportSafePoint(false, preview.deps);
  assert.equal(preview.calls.position, 0);
  assert.deepEqual(preview.calls.logs, []);

  const on = harness({ ok: true, line: "at safe/next-starter/20261110-1", message: "セーフポイント safe/next-starter/20261110-1 の上にいます" });
  reportSafePoint(true, on.deps);
  assert.deepEqual(on.calls.logs, ["✓ セーフポイント safe/next-starter/20261110-1 の上にいます"]);

  const outside = harness(off);
  reportSafePoint(true, outside.deps);
  assert.deepEqual(outside.calls.logs, ["ℹ HEAD abc はセーフポイントではありません"]);
});

test("publicUrlState: 公開の値か business.url があれば Vercel を見ずに決まり、無ければ Vercel の名前で決める。読めなければ unknown", () => {
  const state = (local: string, fallbackIsSample: boolean, names: string[] | null) => {
    let reads = 0;
    const readNames = () => {
      reads += 1;
      return names ? { names: new Set(names) } : { unread: "読めない" };
    };
    return [publicUrlState({ local, fallbackIsSample, readNames }).state, reads];
  };
  assert.deepEqual(state("https://app.example.jp", true, []), ["decided", 0]);
  for (const local of ["", "http://localhost:3000", "https://example.com/"]) {
    assert.deepEqual(state(local, false, []), ["decided", 0], `business.url がある: ${local}`);
    assert.deepEqual(state(local, true, ["APP_BASE_URL"]), ["decided", 1], `Vercel にある: ${local}`);
    assert.deepEqual(state(local, true, ["OTHER"]), ["undecided", 1], `どこにも無い: ${local}`);
    assert.deepEqual(state(local, true, null), ["unknown", 1], `名前を読めない: ${local}`);
  }
});

test("notSentToVercel: APP_BASE_URL の手元の URL・見本の値だけ送らない", () => {
  assert.equal(notSentToVercel("APP_BASE_URL", "http://localhost:3000"), "手元の URL");
  assert.equal(notSentToVercel("APP_BASE_URL", "https://example.com"), "見本の値のまま");
  assert.equal(notSentToVercel("APP_BASE_URL", "https://app.example.jp"), null);
  assert.equal(notSentToVercel("OTHER_URL", "http://localhost:3000"), null);
});
