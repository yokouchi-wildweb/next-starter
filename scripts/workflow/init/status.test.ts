// scripts/workflow/init/status.test.ts — /settle の道のりと状態の表(描き方は作り物の事実、事実の行は一時の clone。gh・tmux・子の処理は差し替え)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { InitError } from "./lib";
import { displayWidth } from "./lib.grid";
import { collectAnswers, collectFacts, collectView, parseStatusOptions, renderRoad, renderStatus, renderTable, type Fact, type Probes } from "./lib.status";

const tmp = mkdtempSync(path.join(tmpdir(), "init-status-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

Object.assign(process.env, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" });
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const write = (root: string, file: string, text: string) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
};

/** next-starter の形の最小の親と、それを clone した直後のリポ */
function clonedFork(name: string) {
  const parent = path.join(tmp, `parent-${name}`);
  mkdirSync(parent);
  git(parent, "init", "-q", "-b", "main");
  write(parent, "repo.json", '{\n  "repo_id": "next-starter",\n  "tier": "root"\n}\n');
  write(parent, "src/lib/CATALOG.md", "# 目録\n\n## next-starter\n");
  write(parent, "src/config/domains/legal.config.ts", "export default {} satisfies LegalOverride;\n");
  write(parent, "package.json", '{\n  "name": "nextjs-app-template"\n}\n');
  write(parent, ".claude/rules/project.md", "# project\n");
  git(parent, "add", "-A");
  git(parent, "commit", "-q", "-m", "base");
  const fork = path.join(tmp, `fork-${name}`);
  git(tmp, "clone", "-q", parent, fork);
  return fork;
}

const probes = (over: Partial<Probes> = {}): Probes => ({
  gh: () => ({ installed: true, login: "acme" }),
  repo: () => "none",
  tmux: () => "ok",
  runner: () => {},
  ...over,
});
const byItem = (facts: Fact[], item: string) => facts.find((f) => f.item === item);

test("道のり: 今の段より前 ■・今 ▶・後 □、聞くの段に (k/N)", () => {
  assert.equal(renderRoad("check", null), "道のり: ▶ 確かめる ─ □ 聞く ─ □ 計画 ─ □ 実行 ─ □ 報告");
  assert.equal(renderRoad("ask", { k: 3, n: 9 }), "道のり: ■ 確かめる ─ ▶ 聞く(3/9) ─ □ 計画 ─ □ 実行 ─ □ 報告");
  assert.equal(renderRoad("report", { k: 9, n: 9 }), "道のり: ■ 確かめる ─ ■ 聞く(9/9) ─ ■ 計画 ─ ■ 実行 ─ ▶ 報告");
});

test("表: 罫線だけ、全角は 2 桁で列が揃う、色の制御文字なし", () => {
  const table = renderTable([
    { item: "部品", state: "なし", next: "pnpm install" },
    { item: "GitHub", state: "ログイン済み(acme)", next: "-" },
  ]);
  const lines = table.split("\n");
  assert.equal(lines.length, 6);
  assert.match(lines[0], /^┌─+┬─+┬─+┐$/);
  assert.match(lines[2], /^├─+┼─+┼─+┤$/);
  assert.match(lines[5], /^└─+┴─+┴─+┘$/);
  assert.equal(new Set(lines.map(displayWidth)).size, 1);
  assert.doesNotMatch(table, /\u001b/);
  assert.equal(displayWidth("部品a"), 5);
});

test("引数: 既定は check、誤りは InitError、--json は事実と段", () => {
  assert.deepEqual(parseStatusOptions([]).stage, "check");
  assert.deepEqual(parseStatusOptions(["--stage=ask", "--asked=2/7"]).asked, { k: 2, n: 7 });
  assert.throws(() => parseStatusOptions(["--stage=later"]), InitError);
  assert.throws(() => parseStatusOptions(["--repo=no-slash"]), InitError);
  assert.equal(parseStatusOptions([]).table, "facts");
  assert.equal(parseStatusOptions(["--table=answers"]).table, "answers");
  assert.throws(() => parseStatusOptions(["--table=all"]), InitError);
  const json = JSON.parse(renderStatus({ stage: "plan", asked: null, json: true }, { facts: [{ item: "部品", state: "あり", next: "-" }] }));
  assert.deepEqual(json.road.map((r: { mark: string }) => r.mark), ["done", "done", "now", "todo", "todo"]);
  assert.equal(json.facts[0].item, "部品");
});

test("事実: 生まれたての clone・履歴・部品なし・答えなし、--repo なしでリポの行は出ない", () => {
  const fork = clonedFork("fresh");
  const facts = collectFacts(fork, { repo: null, answersPath: ".agent/settle.answers.json" }, probes());
  assert.deepEqual(facts.map((f) => f.item), ["clone", "履歴", "部品", "GitHub", "答え", "tmux 起動"]);
  assert.match(byItem(facts, "clone")!.state, /^生まれたて\(origin = .*parent-fresh\)$/);
  assert.equal(byItem(facts, "履歴")!.state, "全部");
  assert.deepEqual(byItem(facts, "部品"), { item: "部品", state: "なし", next: "pnpm install" });
  assert.match(byItem(facts, "答え")!.state, /^まだ無い/);
});

test("事実: fork 元そのもの(worktree・作業の跡 + env)は止め、跡が片方だけなら生まれたてのまま", () => {
  const itself = (facts: Fact[]) => byItem(facts, "clone")!;
  const withWorktree = clonedFork("itself-wt");
  git(withWorktree, "worktree", "add", "-q", "-b", "side", path.join(tmp, "itself-wt-side"));
  const wt = itself(collectFacts(withWorktree, { repo: null, answersPath: "x.json" }, probes()));
  assert.match(wt.state, /^上流\(Tier1\)そのもの\(worktree が 2 個\)$/);
  assert.equal(wt.next, "ここでは走らせない(fork 先の新しい clone で /settle)");
  assert.match(itself(collectFacts(path.join(tmp, "itself-wt-side"), { repo: null, answersPath: "x.json" }, probes())).state, /作業用の worktree の中/);

  const worked = clonedFork("itself-worked");
  git(worked, "commit", "-q", "--allow-empty", "-m", "work");
  assert.match(itself(collectFacts(worked, { repo: null, answersPath: "x.json" }, probes())).state, /^生まれたて/);
  write(worked, ".env.development", "APP_ENV=development\n");
  assert.match(itself(collectFacts(worked, { repo: null, answersPath: "x.json" }, probes())).state, /^上流\(Tier1\)そのもの\(作業の跡\(git の操作の履歴\)と \.env\.development\)$/);

  const envOnly = clonedFork("itself-env");
  write(envOnly, ".env.development", "APP_ENV=development\n");
  assert.match(itself(collectFacts(envOnly, { repo: null, answersPath: "x.json" }, probes())).state, /^生まれたて/);
});

test("事実: upstream があれば走らせ直し、gh・リポ・tmux の状態ごとの行", () => {
  const fork = clonedFork("rerun");
  git(fork, "remote", "rename", "origin", "upstream");
  const facts = collectFacts(fork, { repo: "acme/shop", answersPath: "x.json" }, probes({ repo: () => "content", tmux: () => "no-tmux" }));
  assert.match(byItem(facts, "clone")!.state, /^走らせ直し/);
  assert.deepEqual(byItem(facts, "リポ"), { item: "リポ", state: "acme/shop 中身あり", next: "push 先にしてよいか確かめる" });
  assert.equal(byItem(facts, "tmux 起動")!.state, "tmux なし");
  const loggedOut = collectFacts(fork, { repo: "acme/shop", answersPath: "x.json" }, probes({ gh: () => ({ installed: true, login: null }) }));
  assert.equal(byItem(loggedOut, "GitHub")!.next, "! gh auth login");
  assert.equal(byItem(loggedOut, "リポ")!.state, "acme/shop 読めない");
});

test("事実: 答えがあれば init の計画の数、誤りなら件数(何も書かない)", () => {
  const fork = clonedFork("answers");
  write(fork, ".agent/ok.json", JSON.stringify({ repo_id: "acme-shop", tier: "leaf", origin: "git@github.com:acme/acme-shop.git", overview: "A shop" }));
  const ok = byItem(collectFacts(fork, { repo: null, answersPath: ".agent/ok.json" }, probes()), "答え")!;
  assert.match(ok.state, /^計画 済み \d+・書く [1-9]\d*$/);
  assert.equal(ok.next, "pnpm workflow init apply");
  assert.equal(git(fork, "status", "--porcelain", "--untracked-files=no"), "");
  write(fork, ".agent/bad.json", JSON.stringify({ repo_id: "Bad Name", tier: "root" }));
  const bad = byItem(collectFacts(fork, { repo: null, answersPath: ".agent/bad.json" }, probes()), "答え")!;
  assert.match(bad.state, /^誤り [2-9]\d* 件$/);
});

test("--table=none: 道のりの 1 行だけ(質問ごと)、何も集めない", () => {
  const options = parseStatusOptions(["--stage=ask", "--asked=4/9", "--table=none"]);
  const view = collectView(tmp, options, probes({ gh: () => assert.fail("gh を読んだ"), tmux: () => assert.fail("tmux を読んだ") }));
  assert.deepEqual(view, {});
  assert.equal(renderStatus(options, view), "道のり: ■ 確かめる ─ ▶ 聞く(4/9) ─ □ 計画 ─ □ 実行 ─ □ 報告");
});

test("答えの表: 行の順と出どころ(答え・導いた・既定・例のまま)、罫線で揃う", () => {
  const fork = clonedFork("table");
  const answers = {
    repo_id: "acme-shop",
    tier: "leaf",
    origin: "git@github.com:acme/acme-shop.git",
    overview: "A shop",
    features: { blog: false },
    business: { serviceName: "アクメ商店", description: "小さな店", domain: "acme.jp" },
  };
  write(fork, "src/featureGate/rules/blog.ts", "export {};\n");
  write(fork, ".agent/a.json", JSON.stringify(answers));
  const view = collectAnswers(fork, ".agent/a.json", () => {});
  assert.deepEqual(view.reasons, []);
  assert.deepEqual(view.rows.map((r) => r.item), [
    "repo_id", "tier", "origin", "overview", "package_name", "serviceName", "serviceNameShort", "description", "domain", "url",
    "mail.defaultFrom", "mail.defaultFromName", "launchedAt", "会社", "vercel_plan", "agent", "features",
  ]);
  assert.deepEqual(view.rows.map((r) => r.no), view.rows.map((_, i) => i + 1));
  const row = (item: string) => view.rows.find((r) => r.item === item)!;
  assert.deepEqual([row("repo_id").source, row("serviceName").source, row("description").source], ["答え", "答え", "答え"]);
  assert.deepEqual(row("package_name"), { no: 5, item: "package_name", value: "acme-shop", source: "導いた" });
  assert.deepEqual([row("serviceNameShort").value, row("serviceNameShort").source], ["アクメ商店", "導いた"]);
  assert.deepEqual([row("url").value, row("mail.defaultFrom").value, row("url").source], ["https://acme.jp", "noreply@acme.jp", "導いた"]);
  assert.deepEqual([row("launchedAt").source, row("会社").source], ["例のまま", "例のまま"]);
  assert.deepEqual([row("vercel_plan").value, row("vercel_plan").source, row("agent").source], ["hobby", "既定", "既定"]);
  assert.deepEqual([row("features").value, row("features").source], ["blog off", "答え"]);
  const lines = renderStatus({ stage: "ask", asked: { k: 9, n: 9 }, json: false }, { answers: view }).split("\n");
  assert.equal(lines[0], "道のり: ■ 確かめる ─ ▶ 聞く(9/9) ─ □ 計画 ─ □ 実行 ─ □ 報告");
  assert.match(lines[2], /番号 │ 項目/);
  assert.equal(new Set(lines.slice(1).map(displayWidth)).size, 1);
  assert.equal(git(fork, "status", "--porcelain", "--untracked-files=no"), "");
});

test("答えの表: ファイルが無い・誤りなら表の代わりに理由を 1 行ずつ", () => {
  const fork = clonedFork("table-bad");
  assert.deepEqual(collectAnswers(fork, ".agent/none.json", () => {}).reasons, ["答えのファイル .agent/none.json が無い"]);
  write(fork, ".agent/bad.json", JSON.stringify({ repo_id: "Bad Name", tier: "root", origin: "x", overview: "y" }));
  const bad = collectAnswers(fork, ".agent/bad.json", () => {});
  assert.deepEqual(bad.rows, []);
  assert.ok(bad.reasons.length >= 2);
  const text = renderStatus({ stage: "ask", asked: null, json: false }, { answers: bad }).split("\n");
  assert.equal(text[1], "答えの表を出せない:");
  assert.ok(text.slice(2).every((line) => line.startsWith("- ")));
});
